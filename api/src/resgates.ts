import { randomUUID } from "node:crypto";
import { TIPOS_RESGATE, TRAVA_CARTEIRA, type StatusTx } from "./chain.ts";
import { abrirCarteira } from "./cripto.ts";
import { registrar } from "./eventos.ts";
import { type Ctx, ErroNegocio, brl, usoDiario, valorCotaVigente } from "./pagamentos.ts";
import { ordemDoResgate, verificarEPagar } from "./verificador.ts";

/** Quanto tempo a pessoa tem para ler e confirmar o resgate. */
const VALIDADE_RESGATE_S = 600;
const ESPERA_CONFIRMACAO_MS = 30_000;

type Usuario = { id: string; email: string; carteira: string };

type Resgate = {
  id: string;
  usuario_id: string;
  cotas: number;
  valor_centavos: number;
  mensagem: string;
  prazo: Date;
  estado: string;
  assinatura: string | null;
  tx_hash: string | null;
  erro: string | null;
  criado_em: Date;
  confirmado_em: Date | null;
};

const agora = (ctx: Ctx) => (ctx.agora ? ctx.agora() : Date.now());

const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

// ------------------------------------------------------------------ saldo

/** Cotas que a pessoa pode resgatar agora: o que a rede diz, menos resgates ainda em andamento. */
async function disponivel(ctx: Ctx, u: Usuario) {
  const [naRede, andamento] = await Promise.all([
    ctx.rede.saldo(u.carteira),
    ctx.db.query<{ n: number }>(
      "SELECT COALESCE(sum(cotas), 0)::int AS n FROM resgates WHERE usuario_id = $1 AND estado = 'ENVIADO'",
      [u.id],
    ),
  ]);
  const emAndamento = andamento.rows[0].n;
  return { naRede, disponivel: Math.max(0, naRede - emAndamento) };
}

export async function minhaCarteira(ctx: Ctx, u: Usuario) {
  // tudo em paralelo: rede e banco ficam longe da API, em série isso somava segundos
  const [{ naRede, disponivel: livre }, investimentos, resgates, cota, uso] = await Promise.all([
    disponivel(ctx, u),
    ctx.db.query(
      `SELECT txid AS id, 'INVESTIMENTO' AS tipo, cotas, valor_centavos, estado, iniciado_em AS quando, tx_hash
       FROM cobrancas WHERE usuario_id = $1 ORDER BY iniciado_em DESC LIMIT 20`,
      [u.id],
    ),
    ctx.db.query(
      `SELECT id, 'RESGATE' AS tipo, cotas, valor_centavos, estado, criado_em AS quando, tx_hash
       FROM resgates WHERE usuario_id = $1 ORDER BY criado_em DESC LIMIT 20`,
      [u.id],
    ),
    valorCotaVigente(ctx.db, new Date(agora(ctx)), ctx.config.valorCotaCentavos),
    usoDiario(ctx.db, u.id, agora(ctx)),
  ]);
  const historico = [...investimentos.rows, ...resgates.rows].sort(
    (a: any, b: any) => new Date(b.quando).getTime() - new Date(a.quando).getTime(),
  );
  const limInv = ctx.config.limiteDiarioInvestimentoCentavos;
  const limRes = ctx.config.limiteDiarioResgateCentavos;
  return {
    email: u.email,
    cotas: naRede,
    cotas_disponiveis_para_resgate: Math.min(livre, Math.floor(Math.max(0, limRes - uso.resgatado) / cota)),
    valor_centavos: naRede * cota,
    valor_cota_centavos: cota,
    // limite diário de movimentação (renova à meia-noite de São Paulo)
    limites_hoje: {
      investimento: { limite_centavos: limInv, usado_centavos: uso.investido, disponivel_centavos: Math.max(0, limInv - uso.investido) },
      resgate: { limite_centavos: limRes, usado_centavos: uso.resgatado, disponivel_centavos: Math.max(0, limRes - uso.resgatado) },
    },
    historico,
  };
}

// ------------------------------------------------------------------ prévia

/** Passo 1: monta o pedido e a mensagem em português que a pessoa vai ler ANTES de confirmar. */
export async function previaResgate(ctx: Ctx, u: Usuario, cotasBruto: unknown) {
  const cotas = Number(cotasBruto);
  if (!Number.isInteger(cotas) || cotas < 1 || cotas > 100_000) {
    throw new ErroNegocio(400, "QUANTIDADE_INVALIDA", "Escolha quantas cotas inteiras você quer resgatar.");
  }
  const { disponivel: livre } = await disponivel(ctx, u);
  if (cotas > livre) {
    throw new ErroNegocio(
      400,
      "SALDO_INSUFICIENTE",
      livre === 0
        ? "Você ainda não tem cotas para resgatar."
        : `Você pode resgatar até ${livre} ${livre === 1 ? "cota" : "cotas"}.`,
    );
  }

  const id = randomUUID();
  const cota = await valorCotaVigente(ctx.db, new Date(agora(ctx)), ctx.config.valorCotaCentavos);
  const valor = cotas * cota;
  // segundos inteiros: o contrato compara com block.timestamp
  const prazoS = Math.floor(agora(ctx) / 1000) + VALIDADE_RESGATE_S;
  const mensagem =
    `Autorizo o resgate de ${cotas} ${cotas === 1 ? "cota" : "cotas"} do Fundo Glina Demo, ` +
    `no valor de ${brl(valor)}, a ser depositado via Pix na conta de ${u.email}. ` +
    `Pedido ${id.slice(0, 8)}, válido até ${hora(prazoS * 1000)}.`;
  const limite = ctx.config.limiteDiarioResgateCentavos;

  // Linha do usuário travada: dois pedidos ao mesmo tempo não furam o limite diário juntos.
  await ctx.db.tx(async (t) => {
    await t.query("SELECT id FROM usuarios WHERE id = $1 FOR UPDATE", [u.id]);
    const { resgatado } = await usoDiario(t, u.id, agora(ctx));
    if (resgatado + valor > limite) {
      const resta = Math.max(0, limite - resgatado);
      throw new ErroNegocio(
        400,
        "LIMITE_DIARIO",
        resta < cota
          ? `Você atingiu o limite de ${brl(limite)} em resgates hoje. Amanhã o limite renova.`
          : `Seu limite diário de resgate é ${brl(limite)}. Hoje você ainda pode resgatar até ${Math.floor(resta / cota)} cotas (${brl(Math.floor(resta / cota) * cota)}).`,
      );
    }
    await t.query(
      `INSERT INTO resgates (id, usuario_id, cotas, valor_centavos, mensagem, prazo, estado)
       VALUES ($1, $2, $3, $4, $5, $6, 'AGUARDANDO_CONFIRMACAO')`,
      [id, u.id, cotas, valor, mensagem, new Date(prazoS * 1000)],
    );
  });
  await registrar(ctx, id, "RESGATE_PEDIDO", { cotas, valor_centavos: valor });
  return consultarResgate(ctx, u, id);
}

// ------------------------------------------------------------------ confirmação

/**
 * Passo 2: a pessoa leu e confirmou. Idempotente: clicar duas vezes não queima duas vezes.
 * - Só um pedido sai de AGUARDANDO_CONFIRMACAO (UPDATE com WHERE no estado).
 * - Linha do usuário travada + no máximo um resgate ENVIADO por vez (o nonce do contrato é sequencial).
 * - A assinatura e o hash são gravados ANTES de transmitir, para conseguir reconciliar depois de uma queda.
 */
export async function confirmarResgate(ctx: Ctx, u: Usuario, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroNegocio(404, "RESGATE_NAO_ENCONTRADO", "Pedido de resgate não encontrado.");

  const reservado = await ctx.db.tx(async (t) => {
    await t.query("SELECT id FROM usuarios WHERE id = $1 FOR UPDATE", [u.id]);
    const r = (await t.query<Resgate>("SELECT * FROM resgates WHERE id = $1 AND usuario_id = $2 FOR UPDATE", [id, u.id]))
      .rows[0];
    if (!r) throw new ErroNegocio(404, "RESGATE_NAO_ENCONTRADO", "Pedido de resgate não encontrado.");
    if (r.estado !== "AGUARDANDO_CONFIRMACAO") return null; // já confirmado antes: devolve o estado atual

    if (new Date(r.prazo).getTime() <= agora(ctx)) {
      await t.query("UPDATE resgates SET estado = 'EXPIRADO' WHERE id = $1", [id]);
      return null;
    }
    const outro = await t.query("SELECT 1 FROM resgates WHERE usuario_id = $1 AND estado = 'ENVIADO' LIMIT 1", [u.id]);
    if (outro.rowCount > 0) {
      throw new ErroNegocio(409, "RESGATE_EM_ANDAMENTO", "Você já tem um resgate em andamento. Aguarde ele terminar.");
    }
    await t.query("UPDATE resgates SET estado = 'ENVIADO' WHERE id = $1", [id]);
    return r;
  });
  if (!reservado) return consultarResgate(ctx, u, id);

  let txHash: string | null = null;
  try {
    const { chave_cifrada } = (
      await ctx.db.query<{ chave_cifrada: string }>("SELECT chave_cifrada FROM usuarios WHERE id = $1", [u.id])
    ).rows[0];
    const carteira = abrirCarteira(chave_cifrada, ctx.config.walletKeyHex);
    const prazoS = Math.floor(new Date(reservado.prazo).getTime() / 1000);
    const nonce = await ctx.rede.nonceDe(carteira.address);
    const assinatura = await carteira.signTypedData(await ctx.rede.dominio(), TIPOS_RESGATE, {
      titular: carteira.address,
      cotas: reservado.cotas,
      nonce,
      prazo: prazoS,
      mensagem: reservado.mensagem,
    });

    // o back-end envia e paga o gás; o contrato só aceita porque a assinatura é da titular.
    // Na fila única da carteira do servidor: uma emissão ao mesmo tempo não pega o mesmo nonce.
    const tx = await ctx.db.comTrava(TRAVA_CARTEIRA, async () => {
      const tx = await ctx.rede.prepararResgate({
        titular: carteira.address,
        cotas: reservado.cotas,
        prazo: prazoS,
        mensagem: reservado.mensagem,
        assinatura,
      });
      txHash = tx.hash;
      await ctx.db.query("UPDATE resgates SET assinatura = $2, tx_hash = $3 WHERE id = $1", [id, assinatura, tx.hash]);
      await registrar(ctx, id, "RESGATE_ASSINADO_E_ENVIADO", { tx_hash: tx.hash, nonce: nonce.toString() });
      await ctx.rede.transmitir(tx);
      return tx;
    });
    await aplicarStatus(ctx, id, await ctx.rede.aguardar(tx.hash, ESPERA_CONFIRMACAO_MS));
  } catch (e: any) {
    // Antes de declarar falha, confere se a transação não chegou à rede mesmo assim.
    let s: StatusTx = "DESCONHECIDA";
    if (txHash) s = await ctx.rede.status(txHash).catch(() => "PENDENTE" as StatusTx);
    if (s === "CONFIRMADA" || s === "PENDENTE") await aplicarStatus(ctx, id, s);
    else await marcarFalha(ctx, id, String(e?.message ?? e));
  }
  return consultarResgate(ctx, u, id);
}

async function aplicarStatus(ctx: Ctx, id: string, s: StatusTx) {
  if (s === "CONFIRMADA") {
    const r = await ctx.db.query(
      `UPDATE resgates SET estado = 'CONFIRMADO', erro = NULL, confirmado_em = COALESCE(confirmado_em, now())
       WHERE id = $1 AND estado = 'ENVIADO' RETURNING id`,
      [id],
    );
    if (r.rowCount > 0) await registrar(ctx, id, "RESGATE_CONFIRMADO");
    // cotas queimadas: o verificador confere a prova na rede antes de liberar o dinheiro da custódia
    await verificarEPagar(ctx, id).catch((e) => console.error("[verificador]", (e as Error).message));
  } else if (s === "FALHOU") {
    await marcarFalha(ctx, id, "A operação foi recusada");
  } else if (s === "DESCONHECIDA") {
    await marcarFalha(ctx, id, "A operação não chegou a ser registrada");
  }
  // PENDENTE: continua ENVIADO; a consulta reconcilia depois
}

async function marcarFalha(ctx: Ctx, id: string, erro: string) {
  const r = await ctx.db.query(
    "UPDATE resgates SET estado = 'FALHOU', erro = $2 WHERE id = $1 AND estado = 'ENVIADO' RETURNING id",
    [id, erro.slice(0, 500)],
  );
  if (r.rowCount > 0) await registrar(ctx, id, "RESGATE_FALHOU", { erro });
}

// ------------------------------------------------------------------ consulta

const MENSAGENS: Record<string, string> = {
  AGUARDANDO_CONFIRMACAO: "Leia a mensagem abaixo e confirme para resgatar.",
  ENVIADO: "Processando seu resgate…",
  CONFIRMADO: "Resgate concluído!",
  FALHOU: "Não foi possível concluir o resgate. Suas cotas continuam com você.",
  EXPIRADO: "Esse pedido de resgate expirou. Faça um novo.",
};

export async function consultarResgate(ctx: Ctx, u: Usuario, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroNegocio(404, "RESGATE_NAO_ENCONTRADO", "Pedido de resgate não encontrado.");
  const ler = async () =>
    (await ctx.db.query<Resgate>("SELECT * FROM resgates WHERE id = $1 AND usuario_id = $2", [id, u.id])).rows[0];
  let r = await ler();
  if (!r) throw new ErroNegocio(404, "RESGATE_NAO_ENCONTRADO", "Pedido de resgate não encontrado.");

  // reconciliação preguiçosa: quem pergunta faz o estado andar
  if (r.estado === "ENVIADO" && r.tx_hash) {
    const s = await ctx.rede.status(r.tx_hash).catch(() => "PENDENTE" as StatusTx);
    if (s !== "PENDENTE") {
      await aplicarStatus(ctx, id, s);
      r = await ler();
    }
  }
  if (r.estado === "AGUARDANDO_CONFIRMACAO" && new Date(r.prazo).getTime() <= agora(ctx)) {
    await ctx.db.query("UPDATE resgates SET estado = 'EXPIRADO' WHERE id = $1 AND estado = 'AGUARDANDO_CONFIRMACAO'", [id]);
    r = await ler();
  }

  const concluido = r.estado === "CONFIRMADO";
  // pagamento em reais: só depois que o verificador conferiu a prova na rede
  let ordem = concluido ? await ordemDoResgate(ctx, r.id) : null;
  if (concluido && !ordem) ordem = await verificarEPagar(ctx, r.id).catch(() => null);
  const pagamento = !concluido
    ? null
    : {
        estado: ordem ? ordem.estado : "EM_VERIFICACAO",
        valor_centavos: r.valor_centavos,
        verificacoes: ordem?.verificacoes ?? [],
        aviso: "Demonstração: o Pix de saída é simulado, a partir de uma conta de custódia simulada.",
      };
  const mensagem = !concluido
    ? MENSAGENS[r.estado]
    : ordem?.estado === "PAGA_SIMULADA"
      ? `Resgate concluído! Conferimos o registro e liberamos ${brl(r.valor_centavos)} via Pix para a sua conta.`
      : ordem?.estado === "RECUSADA"
        ? "Suas cotas foram resgatadas, mas encontramos uma divergência na conferência. O pagamento ficou retido para análise da equipe."
        : `Suas cotas foram resgatadas. Estamos conferindo o registro para liberar ${brl(r.valor_centavos)}.`;
  return {
    id: r.id,
    estado: r.estado,
    mensagem,
    pagamento,
    /** O texto exato que a pessoa autoriza. O site mostra isso ANTES do botão de confirmar. */
    mensagem_para_assinar: r.mensagem,
    cotas: r.cotas,
    valor_centavos: r.valor_centavos,
    prazo: r.prazo,
    concluido,
    falha: r.estado === "FALHOU" || r.estado === "EXPIRADO",
    recibo: concluido
      ? {
          id_resgate: r.id,
          cotas: r.cotas,
          valor_centavos: r.valor_centavos,
          estado: r.estado,
          rede: ctx.rede.nome,
          tx_hash: r.tx_hash,
          comprovante_url: r.tx_hash && ctx.config.explorerTxUrl ? ctx.config.explorerTxUrl + r.tx_hash : null,
          aviso: "Demonstração: o depósito via Pix do valor resgatado é simulado.",
        }
      : null,
  };
}
