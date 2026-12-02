import { randomBytes } from "node:crypto";
import type { Config } from "./config.ts";
import type { Consulta, Db } from "./db.ts";
import type { Rede } from "./chain.ts";
import { novaCarteira, novoTxid, sha256, verificarWebhook } from "./cripto.ts";
import { registrar } from "./eventos.ts";

export type Ctx = {
  db: Db;
  rede: Rede;
  config: Config;
  /** Acorda o worker na hora em que um pagamento é confirmado (opcional). */
  acordarWorker?: () => void;
  agora?: () => number;
};

const agora = (ctx: Ctx) => (ctx.agora ? ctx.agora() : Date.now());

/** R$ 1.234,56 (com espaço normal, para não quebrar em terminal/JSON). */
export const brl = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");

export class ErroNegocio extends Error {
  http: number;
  codigo: string;
  constructor(http: number, codigo: string, mensagem: string) {
    super(mensagem);
    this.http = http;
    this.codigo = codigo;
  }
}

// ------------------------------------------------------------------ sessão
// O login em si (código de 6 dígitos e passkey) fica em login.ts e passkeys.ts.

/** Busca o usuário pelo e-mail; na primeira vez cria a carteira em segundo plano. */
export async function usuarioPorEmail(ctx: Ctx, email: string) {
  let usuario = (await ctx.db.query<{ id: string }>("SELECT id FROM usuarios WHERE email = $1", [email])).rows[0];
  if (usuario) return { id: usuario.id, novo: false };
  const c = novaCarteira(ctx.config.walletKeyHex);
  const ins = await ctx.db.query<{ id: string }>(
    `INSERT INTO usuarios (email, carteira, chave_cifrada) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [email, c.endereco, c.chaveCifrada],
  );
  usuario = ins.rows[0] ?? (await ctx.db.query<{ id: string }>("SELECT id FROM usuarios WHERE email = $1", [email])).rows[0];
  return { id: usuario.id, novo: ins.rowCount === 1 };
}

/**
 * Login por e-mail numa única ida ao banco: acha a conta (ou cria, com carteira nova) e já abre a sessão.
 * Dentro do mesmo comando o SELECT não enxerga a linha que o INSERT acabou de criar,
 * então exatamente um dos dois ramos do UNION devolve a conta.
 */
export async function entrarComEmail(ctx: Ctx, email: string) {
  const c = novaCarteira(ctx.config.walletKeyHex);
  const token = randomBytes(32).toString("hex");
  const r = await ctx.db.query<{ id: string; novo: boolean }>(
    `WITH criada AS (
       INSERT INTO usuarios (email, carteira, chave_cifrada) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id
     ), conta AS (
       SELECT id, true AS novo FROM criada
       UNION ALL
       SELECT id, false AS novo FROM usuarios WHERE email = $1
     ), sessao AS (
       INSERT INTO sessoes (token_hash, usuario_id, expira_em)
       SELECT $4, id, now() + interval '12 hours' FROM conta
     )
     SELECT id, novo FROM conta`,
    [email, c.endereco, c.chaveCifrada, sha256(token)],
  );
  if (r.rows.length !== 1) throw new Error("login: conta não encontrada nem criada");
  return { token, novo: r.rows[0].novo };
}

/** Abre uma sessão de 12 h. Só o hash do token fica no banco. */
export async function abrirSessao(ctx: Ctx, usuarioId: string) {
  const token = randomBytes(32).toString("hex");
  await ctx.db.query(
    "INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + interval '12 hours')",
    [sha256(token), usuarioId],
  );
  return token;
}

export async function usuarioDaSessao(ctx: Ctx, token: string | undefined) {
  if (!token) return null;
  const r = await ctx.db.query<{ id: string; email: string; carteira: string }>(
    `SELECT u.id, u.email, u.carteira FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = $1 AND s.expira_em > now()`,
    [sha256(token)],
  );
  return r.rows[0] ?? null;
}

// ------------------------------------------------------------------ cobrança

export type Cobranca = {
  txid: string;
  usuario_id: string;
  valor_centavos: number;
  cotas: number;
  estado: string;
  vence_em: Date;
  iniciado_em: Date;
  pago_em: Date | null;
  confirmado_em: Date | null;
  tx_hash: string | null;
  erro: string | null;
};

/** Valor da cota vigente num instante (tabela valor_cota). Sem linha na tabela, usa a configuração. */
export async function valorCotaVigente(db: Consulta, em: Date, padrao: number) {
  const r = await db.query<{ centavos: number }>(
    "SELECT centavos FROM valor_cota WHERE vigente_desde <= $1 ORDER BY vigente_desde DESC LIMIT 1",
    [em],
  );
  return r.rows[0]?.centavos ?? padrao;
}

/** Meia-noite de hoje em São Paulo (UTC-3, sem horário de verão desde 2019). */
export function inicioDoDiaSP(ms: number) {
  const tres = 3 * 3_600_000;
  return new Date(Math.floor((ms - tres) / 86_400_000) * 86_400_000 + tres);
}

/**
 * Quanto a pessoa já movimentou hoje (dia de São Paulo).
 * Investimento: Pix pagos ou ainda válidos (vencido/divergente não conta).
 * Resgate: pedidos em andamento, confirmados ou ainda dentro do prazo de confirmação.
 */
export async function usoDiario(db: Consulta, usuarioId: string, agoraMs: number) {
  const desde = inicioDoDiaSP(agoraMs);
  const agoraD = new Date(agoraMs);
  const inv = await db.query<{ n: number }>(
    `SELECT COALESCE(sum(valor_centavos), 0)::int AS n FROM cobrancas
     WHERE usuario_id = $1 AND iniciado_em >= $2
       AND estado NOT IN ('VENCIDA', 'VALOR_DIVERGENTE')
       AND NOT (estado = 'COBRANCA_CRIADA' AND vence_em < $3)`,
    [usuarioId, desde, agoraD],
  );
  const res = await db.query<{ n: number }>(
    `SELECT COALESCE(sum(valor_centavos), 0)::int AS n FROM resgates
     WHERE usuario_id = $1 AND criado_em >= $2
       AND (estado IN ('ENVIADO', 'CONFIRMADO') OR (estado = 'AGUARDANDO_CONFIRMACAO' AND prazo > $3))`,
    [usuarioId, desde, agoraD],
  );
  return { investido: inv.rows[0].n, resgatado: res.rows[0].n };
}

export async function criarCobranca(ctx: Ctx, usuarioId: string, valorBruto: unknown) {
  const valor = Number(valorBruto);
  const cota = await valorCotaVigente(ctx.db, new Date(agora(ctx)), ctx.config.valorCotaCentavos);
  if (!Number.isInteger(valor) || valor < cota || valor > 1_000_000 || valor % cota !== 0) {
    throw new ErroNegocio(
      400,
      "VALOR_INVALIDO",
      `Escolha um valor entre ${brl(cota)} e R$ 10.000,00, em múltiplos de ${brl(cota)}.`,
    );
  }
  const txid = novoTxid();
  const venceEm = new Date(agora(ctx) + ctx.config.validadeCobrancaS * 1000);
  const limite = ctx.config.limiteDiarioInvestimentoCentavos;

  // Linha do usuário travada: dois Pix pedidos ao mesmo tempo não furam o limite diário juntos.
  await ctx.db.tx(async (t) => {
    await t.query("SELECT id FROM usuarios WHERE id = $1 FOR UPDATE", [usuarioId]);
    const { investido } = await usoDiario(t, usuarioId, agora(ctx));
    if (investido + valor > limite) {
      const resta = Math.max(0, limite - investido);
      throw new ErroNegocio(
        400,
        "LIMITE_DIARIO",
        resta === 0
          ? `Você atingiu o limite de ${brl(limite)} em investimentos hoje. Amanhã o limite renova.`
          : `Seu limite diário de investimento é ${brl(limite)}. Hoje você ainda pode investir ${brl(resta)}.`,
      );
    }
    await t.query(
      `INSERT INTO cobrancas (txid, usuario_id, valor_centavos, cotas, estado, vence_em, iniciado_em)
       VALUES ($1, $2, $3, $4, 'COBRANCA_CRIADA', $5, $6)`,
      [txid, usuarioId, valor, valor / cota, venceEm, new Date(agora(ctx))],
    );
  });
  await registrar(ctx, txid, "COBRANCA_CRIADA", { valor_centavos: valor, cotas: valor / cota });
  return consultarCobranca(ctx, txid, usuarioId);
}

/** Estado da cobrança visto pelo site (polling a cada 1 s). */
export async function consultarCobranca(ctx: Ctx, txid: string, usuarioId: string) {
  // vencimento "preguiçoso": quem pergunta já vê VENCIDA, sem precisar de um cron
  await ctx.db.query(
    `UPDATE cobrancas SET estado = 'VENCIDA', atualizado_em = now()
     WHERE txid = $1 AND estado = 'COBRANCA_CRIADA' AND vence_em < $2`,
    [txid, new Date(agora(ctx))],
  );
  const c = (
    await ctx.db.query<Cobranca & Devolucao>(
      `SELECT c.*, d.valor_centavos AS devolucao_valor, d.motivo AS devolucao_motivo, d.criado_em AS devolucao_em
       FROM cobrancas c LEFT JOIN devolucoes d ON d.txid = c.txid
       WHERE c.txid = $1 AND c.usuario_id = $2`,
      [txid, usuarioId],
    )
  ).rows[0];
  if (!c) throw new ErroNegocio(404, "COBRANCA_NAO_ENCONTRADA", "Cobrança não encontrada.");
  return apresentar(ctx, c);
}

type Devolucao = { devolucao_valor: number | null; devolucao_motivo: string | null; devolucao_em: Date | null };

/** Mensagem do estado; nos casos de devolução, diz quanto entrou e que foi devolvido. */
function mensagemDe(c: Cobranca & Devolucao) {
  const v = c.devolucao_valor;
  if (v && c.devolucao_motivo === "VALOR_DIVERGENTE") {
    return `Recebemos ${brl(v)}, mas o combinado era ${brl(c.valor_centavos)}. Nenhuma cota foi emitida e devolvemos ${brl(v)} para a conta de onde o Pix saiu.`;
  }
  if (v && c.devolucao_motivo === "PAGO_APOS_VENCIMENTO") {
    return `Seu Pix chegou depois do vencimento. Nenhuma cota foi emitida e devolvemos ${brl(v)} para a conta de onde o Pix saiu.`;
  }
  return MENSAGENS[c.estado] ?? c.estado;
}

const MENSAGENS: Record<string, string> = {
  COBRANCA_CRIADA: "Aguardando o seu Pix.",
  PAGAMENTO_CONFIRMADO: "Pagamento recebido! Preparando suas cotas…",
  EMISSAO_ENVIADA: "Registrando suas cotas…",
  EMISSAO_ATRASADA: "Está demorando um pouco mais que o normal. Seu pagamento está garantido e vamos finalizar sozinhos.",
  EMISSAO_CONFIRMADA: "Pronto! Suas cotas já estão na sua conta.",
  EMISSAO_FALHOU: "Não conseguimos finalizar agora. Seu pagamento está registrado e nossa equipe vai concluir a emissão.",
  VENCIDA: "Esse Pix venceu. Gere um novo para continuar.",
  // sempre vem com devolução (ver mensagemDe); este texto só aparece se o registro da devolução sumir
  VALOR_DIVERGENTE: "O valor pago é diferente do combinado. Nenhuma cota foi emitida.",
};

const ETAPA: Record<string, number> = {
  COBRANCA_CRIADA: 1,
  PAGAMENTO_CONFIRMADO: 2,
  EMISSAO_ENVIADA: 3,
  EMISSAO_ATRASADA: 3,
  EMISSAO_CONFIRMADA: 4,
};

function apresentar(ctx: Ctx, c: Cobranca & Devolucao) {
  const ms = (d: Date | null) => (d ? new Date(d).getTime() : null);
  const fim = ms(c.confirmado_em);
  const concluida = c.estado === "EMISSAO_CONFIRMADA";
  const falhaFinal = ["VENCIDA", "VALOR_DIVERGENTE", "EMISSAO_FALHOU"].includes(c.estado);
  return {
    txid: c.txid,
    estado: c.estado,
    mensagem: mensagemDe(c),
    // dinheiro que entrou mas não virou cota. Na demo a devolução é simulada, e isso é dito com clareza.
    devolucao: c.devolucao_valor
      ? {
          valor_centavos: c.devolucao_valor,
          motivo: c.devolucao_motivo,
          estado: "DEVOLVIDA_SIMULADA",
          em: c.devolucao_em,
          aviso: "Demonstração: a devolução via Pix é simulada.",
        }
      : null,
    etapa: ETAPA[c.estado] ?? null,
    concluida,
    falha: falhaFinal,
    valor_centavos: c.valor_centavos,
    cotas: c.cotas,
    vence_em: c.vence_em,
    iniciado_em: c.iniciado_em,
    confirmado_em: c.confirmado_em,
    duracao_ms: fim ? fim - ms(c.iniciado_em)! : null,
    // QR de demonstração: NÃO é um Pix real
    pix_copia_e_cola: `DEMO-PIX|txid=${c.txid}|valor=${(c.valor_centavos / 100).toFixed(2)}`,
    // recibo só existe quando a emissão foi CONFIRMADA na rede. Nunca antes.
    recibo: concluida
      ? {
          id_pagamento: c.txid,
          valor_centavos: c.valor_centavos,
          cotas: c.cotas,
          estado: c.estado,
          rede: ctx.rede.nome,
          tx_hash: c.tx_hash,
          comprovante_url: c.tx_hash && ctx.config.explorerTxUrl ? ctx.config.explorerTxUrl + c.tx_hash : null,
        }
      : null,
  };
}

// ------------------------------------------------------------------ webhook Pix

export type EventoPix = { id: string; txid: string; valor_centavos: number; pago_em: string };
export type RespostaWebhook = { http: number; corpo: { resultado: string; mensagem?: string } };

function validarEvento(x: any): EventoPix | null {
  if (!x || typeof x !== "object") return null;
  if (typeof x.id !== "string" || !/^[\w-]{8,64}$/.test(x.id)) return null;
  if (typeof x.txid !== "string" || !/^[a-zA-Z0-9]{26,35}$/.test(x.txid)) return null;
  if (!Number.isInteger(x.valor_centavos) || x.valor_centavos <= 0) return null;
  if (typeof x.pago_em !== "string" || Number.isNaN(Date.parse(x.pago_em))) return null;
  return { id: x.id, txid: x.txid, valor_centavos: x.valor_centavos, pago_em: x.pago_em };
}

/**
 * O coração do desafio. Travas contra emitir duas vezes:
 *  1. id do evento é PRIMARY KEY em webhooks_recebidos (mesmo aviso = ignorado)
 *  2. a cobrança é travada (FOR UPDATE) e só sai de COBRANCA_CRIADA uma vez
 *  3. outbox tem UNIQUE(txid): no máximo uma tarefa de emissão por Pix
 *  4. o contrato guarda pagamentoProcessado[paymentId] e reverte se repetir
 * Tudo numa transação só: se o servidor cair no meio, nada fica pela metade.
 */
export async function receberWebhookPix(
  ctx: Ctx,
  corpoBruto: string,
  cab: { timestamp?: string; assinatura?: string },
): Promise<RespostaWebhook> {
  const rejeitar = async (http: number, motivo: string): Promise<RespostaWebhook> => {
    await ctx.db.query("INSERT INTO webhooks_rejeitados (motivo, corpo) VALUES ($1, $2)", [
      motivo,
      corpoBruto.slice(0, 4000),
    ]);
    return { http, corpo: { resultado: motivo } };
  };

  const v = verificarWebhook(
    ctx.config.webhookSecret,
    cab.timestamp,
    corpoBruto,
    cab.assinatura,
    agora(ctx),
    ctx.config.toleranciaWebhookS,
  );
  if (!v.ok) return rejeitar(401, v.motivo);

  let evento: EventoPix | null = null;
  try {
    evento = validarEvento(JSON.parse(corpoBruto));
  } catch {}
  if (!evento) return rejeitar(400, "FORMATO_INVALIDO");
  const ev = evento;

  const resposta = await ctx.db.tx(async (t): Promise<RespostaWebhook> => {
    const novo = await t.query(
      `INSERT INTO webhooks_recebidos (id, txid, corpo) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (id) DO NOTHING RETURNING id`,
      [ev.id, ev.txid, JSON.stringify(ev)],
    );
    if (novo.rowCount === 0) return { http: 200, corpo: { resultado: "REPETIDO", mensagem: "Evento já processado." } };

    const marcar = async (resultado: string, http = 200): Promise<RespostaWebhook> => {
      await t.query("UPDATE webhooks_recebidos SET resultado = $2 WHERE id = $1", [ev.id, resultado]);
      return { http, corpo: { resultado } };
    };

    const c = (await t.query<Cobranca>("SELECT * FROM cobrancas WHERE txid = $1 FOR UPDATE", [ev.txid])).rows[0];
    if (!c) return marcar("COBRANCA_INEXISTENTE", 404);

    // "VENCIDA" pode ser só o que a TELA mostrou (ninguém pagou ainda) ou um pagamento atrasado já
    // devolvido. No primeiro caso o aviso do banco ainda manda: se ele diz que pagou a tempo, vale.
    const jaDevolvido =
      (await t.query("SELECT 1 FROM devolucoes WHERE txid = $1", [c.txid])).rowCount > 0;
    const aberta = c.estado === "COBRANCA_CRIADA" || (c.estado === "VENCIDA" && !c.pago_em && !jaDevolvido);

    // já pago, já devolvido etc.: aviso fora de ordem ou repetido com outro id → não muda nada.
    // (no Pix, um txid só pode ser pago uma vez; um segundo aviso é duplicata do banco, não dinheiro novo)
    if (!aberta) return marcar(`IGNORADO_${c.estado}`);

    // O dinheiro ENTROU mas não pode virar cota: registra a devolução na mesma transação.
    const devolver = async (motivo: "VALOR_DIVERGENTE" | "PAGO_APOS_VENCIMENTO") => {
      await t.query(
        `INSERT INTO devolucoes (txid, id_evento, valor_centavos, motivo) VALUES ($1, $2, $3, $4)
         ON CONFLICT (txid) DO NOTHING`,
        [c.txid, ev.id, ev.valor_centavos, motivo],
      );
      // extrato da custódia: o dinheiro entrou e saiu de volta (os dois lançamentos ficam registrados)
      await t.query(
        `INSERT INTO custodia_movimentos (tipo, ref, valor_centavos) VALUES
           ('ENTRADA_PIX', $1, $2), ('SAIDA_DEVOLUCAO', $1, $2)
         ON CONFLICT (tipo, ref) DO NOTHING`,
        [c.txid, ev.valor_centavos],
      );
    };

    if (Date.parse(ev.pago_em) > new Date(c.vence_em).getTime()) {
      await t.query(
        `UPDATE cobrancas SET estado = 'VENCIDA', erro = 'Pago depois do vencimento', atualizado_em = now() WHERE txid = $1`,
        [c.txid],
      );
      await devolver("PAGO_APOS_VENCIMENTO");
      return marcar("VENCIDA");
    }

    if (ev.valor_centavos !== c.valor_centavos) {
      await t.query(
        `UPDATE cobrancas SET estado = 'VALOR_DIVERGENTE', erro = $2, atualizado_em = now() WHERE txid = $1`,
        [c.txid, `Esperado ${c.valor_centavos} centavos, recebido ${ev.valor_centavos}`],
      );
      await devolver("VALOR_DIVERGENTE");
      return marcar("VALOR_DIVERGENTE");
    }

    await t.query(
      `UPDATE cobrancas SET estado = 'PAGAMENTO_CONFIRMADO', pago_em = $2, atualizado_em = now() WHERE txid = $1`,
      [c.txid, new Date(ev.pago_em)],
    );
    await t.query("INSERT INTO outbox (txid) VALUES ($1) ON CONFLICT (txid) DO NOTHING", [c.txid]);
    // o dinheiro do Pix entra na conta de custódia (mesma transação: pagamento + tarefa + extrato, ou nada)
    await t.query(
      `INSERT INTO custodia_movimentos (tipo, ref, valor_centavos) VALUES ('ENTRADA_PIX', $1, $2)
       ON CONFLICT (tipo, ref) DO NOTHING`,
      [c.txid, ev.valor_centavos],
    );
    return marcar("ACEITO");
  });

  // só registra na linha do tempo avisos AUTÊNTICOS (assinatura ok): um golpista não suja o histórico de ninguém
  await registrar(ctx, ev.txid, "WEBHOOK", { id_evento: ev.id, resultado: resposta.corpo.resultado });
  if (resposta.corpo.resultado === "VALOR_DIVERGENTE" || resposta.corpo.resultado === "VENCIDA") {
    await registrar(ctx, ev.txid, "DEVOLUCAO_SIMULADA", {
      valor_centavos: ev.valor_centavos,
      motivo: resposta.corpo.resultado === "VENCIDA" ? "PAGO_APOS_VENCIMENTO" : "VALOR_DIVERGENTE",
    });
  }
  if (resposta.corpo.resultado === "ACEITO") ctx.acordarWorker?.();
  return resposta;
}
