import { verifyTypedData } from "ethers";
import { TIPOS_RESGATE } from "./chain.ts";
import { registrar } from "./eventos.ts";
import { type Ctx, brl, valorCotaVigente } from "./pagamentos.ts";

/**
 * VERIFICADOR DE RESGATES: a ponte entre a rede e o dinheiro fora dela.
 *
 * O pagamento em reais (Pix de saída, saindo da conta de custódia simulada) só é liberado depois de
 * conferir, de forma DETERMINÍSTICA, a prova que está NA REDE, e não o que o nosso banco "acha":
 *   1. a transação foi confirmada e o evento veio do NOSSO contrato;
 *   2. há exatamente um resgate na transação;
 *   3. o resgate é da pessoa dona do pedido (cotista certo);
 *   4. a assinatura EIP-712 confere com a titular (conferida de novo aqui, fora do contrato);
 *   5. quantidade e mensagem são exatamente as do pedido;
 *   6. a cotista é elegível (conta ativa e não resgata mais cotas do que recebeu);
 *   7. o valor bate com a cota VIGENTE na hora do bloco;
 *   8. a conta de custódia tem saldo.
 * Mesmas entradas → mesma decisão. Tudo fica gravado (ordens_pagamento.verificacoes + eventos).
 * Idempotente: uma ordem por resgate e por transação (UNIQUE). Rodar de novo devolve a mesma ordem.
 */

export type Verificacao = { regra: string; ok: boolean; detalhe: string };

type Ordem = {
  id: string;
  resgate_id: string;
  tx_hash: string;
  estado: "PAGA_SIMULADA" | "RECUSADA";
  motivo: string | null;
  valor_centavos: number;
  verificacoes: Verificacao[];
  criado_em: Date;
};

const igual = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export async function saldoCustodia(ctx: Ctx) {
  const r = await ctx.db.query<{ entradas: number; saidas: number }>(
    `SELECT COALESCE(sum(valor_centavos) FILTER (WHERE tipo = 'ENTRADA_PIX'), 0)::int AS entradas,
            COALESCE(sum(valor_centavos) FILTER (WHERE tipo <> 'ENTRADA_PIX'), 0)::int AS saidas
     FROM custodia_movimentos`,
  );
  const { entradas, saidas } = r.rows[0];
  return { entradas_centavos: entradas, saidas_centavos: saidas, saldo_centavos: entradas - saidas };
}

export async function ordemDoResgate(ctx: Ctx, resgateId: string) {
  return (await ctx.db.query<Ordem>("SELECT * FROM ordens_pagamento WHERE resgate_id = $1", [resgateId])).rows[0] ?? null;
}

/**
 * Verifica um resgate CONFIRMADO e, se tudo bater, libera o pagamento da custódia.
 * Devolve a ordem, ou null se ainda não dá para decidir (rede não confirmou ou não respondeu): tenta depois.
 */
export async function verificarEPagar(ctx: Ctx, resgateId: string): Promise<Ordem | null> {
  const existente = await ordemDoResgate(ctx, resgateId);
  if (existente) return existente;

  const r = (
    await ctx.db.query<{
      id: string;
      usuario_id: string;
      cotas: number;
      valor_centavos: number;
      mensagem: string;
      prazo: Date;
      assinatura: string | null;
      tx_hash: string | null;
      carteira: string;
      bloqueado: boolean;
    }>(
      `SELECT r.id, r.usuario_id, r.cotas, r.valor_centavos, r.mensagem, r.prazo, r.assinatura, r.tx_hash,
              u.carteira, u.bloqueado
       FROM resgates r JOIN usuarios u ON u.id = r.usuario_id
       WHERE r.id = $1 AND r.estado = 'CONFIRMADO' AND r.tx_hash IS NOT NULL`,
      [resgateId],
    )
  ).rows[0];
  if (!r) return null;

  let prova;
  try {
    prova = await ctx.rede.lerResgate(r.tx_hash!);
  } catch {
    return null; // rede fora do ar: nada é pago, tenta de novo depois
  }
  if (prova.status === "PENDENTE" || prova.status === "DESCONHECIDA") return null;

  const v: Verificacao[] = [];
  const checar = (regra: string, ok: boolean, detalhe: string) => v.push({ regra, ok, detalhe });
  const dom = await ctx.rede.dominio();
  const ev = prova.eventos[0];

  checar(
    "Transação confirmada no contrato oficial",
    prova.status === "CONFIRMADA" && prova.contratos.length > 0 && prova.contratos.every((c) => igual(c, dom.verifyingContract)),
    `status ${prova.status}, bloco ${prova.bloco ?? "-"}, contrato ${prova.contratos.join(", ") || "nenhum"}`,
  );
  checar("Exatamente um resgate na transação", prova.eventos.length === 1, `${prova.eventos.length} evento(s) CotaResgatada`);
  checar(
    "Resgate é da pessoa dona do pedido (cotista certo)",
    igual(ev?.titular, r.carteira),
    `titular na rede ${ev?.titular ?? "-"}, carteira da pessoa ${r.carteira}`,
  );

  let assinante: string | null = null;
  try {
    if (ev && r.assinatura) {
      assinante = verifyTypedData(
        dom,
        TIPOS_RESGATE,
        { titular: ev.titular, cotas: ev.quantidade, nonce: ev.nonce, prazo: Math.floor(new Date(r.prazo).getTime() / 1000), mensagem: ev.mensagem },
        r.assinatura,
      );
    }
  } catch {}
  checar("Assinatura confere com a titular", igual(assinante, r.carteira), `assinada por ${assinante ?? "ninguém válido"}`);

  checar(
    "Quantidade e mensagem iguais ao pedido",
    !!ev && ev.quantidade === r.cotas && ev.mensagem === r.mensagem,
    ev ? `${ev.quantidade} cotas na rede × ${r.cotas} no pedido; mensagem ${ev.mensagem === r.mensagem ? "idêntica" : "DIFERENTE"}` : "sem evento",
  );

  const recebidas = (
    await ctx.db.query<{ n: number }>(
      "SELECT COALESCE(sum(cotas), 0)::int AS n FROM cobrancas WHERE usuario_id = $1 AND estado = 'EMISSAO_CONFIRMADA'",
      [r.usuario_id],
    )
  ).rows[0].n;
  const jaPagas = (
    await ctx.db.query<{ n: number }>(
      `SELECT COALESCE(sum(o.cotas), 0)::int AS n FROM ordens_pagamento o JOIN resgates x ON x.id = o.resgate_id
       WHERE x.usuario_id = $1 AND o.estado = 'PAGA_SIMULADA'`,
      [r.usuario_id],
    )
  ).rows[0].n;
  checar(
    "Cotista elegível",
    !r.bloqueado && jaPagas + r.cotas <= recebidas,
    `${r.bloqueado ? "conta BLOQUEADA; " : "conta ativa; "}recebeu ${recebidas} cotas, já resgatou ${jaPagas}, pede ${r.cotas}`,
  );

  const em = new Date((prova.timestampS ?? Math.floor(Date.now() / 1000)) * 1000);
  const cota = await valorCotaVigente(ctx.db, em, ctx.config.valorCotaCentavos);
  checar(
    "Valor pela cota vigente",
    r.valor_centavos === r.cotas * cota,
    `${r.cotas} × ${brl(cota)} (vigente em ${em.toISOString()}) = ${brl(r.cotas * cota)}; pedido ${brl(r.valor_centavos)}`,
  );

  const { saldo_centavos } = await saldoCustodia(ctx);
  checar("Saldo na conta de custódia", saldo_centavos >= r.valor_centavos, `saldo ${brl(saldo_centavos)}, pagamento ${brl(r.valor_centavos)}`);

  const aprovado = v.every((x) => x.ok);
  const motivo = aprovado ? null : v.filter((x) => !x.ok).map((x) => x.regra).join("; ");

  // Ordem + saída da custódia na MESMA transação do banco: ou os dois, ou nenhum.
  const criada = await ctx.db.tx(async (t) => {
    const ins = await t.query(
      `INSERT INTO ordens_pagamento
         (resgate_id, tx_hash, titular, cotas, valor_centavos, valor_cota_centavos, bloco, estado, motivo, verificacoes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       ON CONFLICT DO NOTHING RETURNING id`,
      [r.id, r.tx_hash, r.carteira, r.cotas, r.valor_centavos, cota, prova.bloco, aprovado ? "PAGA_SIMULADA" : "RECUSADA", motivo, JSON.stringify(v)],
    );
    if (ins.rowCount === 0) return false; // outra execução decidiu primeiro
    if (aprovado) {
      await t.query(
        `INSERT INTO custodia_movimentos (tipo, ref, valor_centavos) VALUES ('SAIDA_RESGATE', $1, $2)
         ON CONFLICT (tipo, ref) DO NOTHING`,
        [r.id, r.valor_centavos],
      );
    }
    return true;
  });

  if (criada) {
    await registrar(ctx, r.id, "VERIFICACAO_NA_REDE", { aprovado, verificacoes: v });
    await registrar(ctx, r.id, aprovado ? "PAGAMENTO_LIBERADO_SIMULADO" : "PAGAMENTO_RETIDO", {
      valor_centavos: r.valor_centavos,
      ...(motivo ? { motivo } : {}),
    });
  }
  return ordemDoResgate(ctx, r.id);
}

/** Varredura: resgates confirmados que ainda não têm ordem (ex.: o servidor caiu logo depois). */
export async function verificarPendentes(ctx: Ctx, limite = 10) {
  const r = await ctx.db.query<{ id: string }>(
    `SELECT r.id FROM resgates r LEFT JOIN ordens_pagamento o ON o.resgate_id = r.id
     WHERE r.estado = 'CONFIRMADO' AND o.id IS NULL ORDER BY r.confirmado_em LIMIT $1`,
    [limite],
  );
  let feitas = 0;
  for (const { id } of r.rows) if (await verificarEPagar(ctx, id).catch(() => null)) feitas++;
  return feitas;
}

/** Extrato da custódia para a tela de demo / auditoria. */
export async function extratoCustodia(ctx: Ctx) {
  const mov = await ctx.db.query(
    "SELECT tipo, ref, valor_centavos, criado_em FROM custodia_movimentos ORDER BY id DESC LIMIT 30",
  );
  const ordens = await ctx.db.query(
    `SELECT resgate_id, tx_hash, cotas, valor_centavos, estado, motivo, criado_em
     FROM ordens_pagamento ORDER BY criado_em DESC LIMIT 20`,
  );
  return {
    ...(await saldoCustodia(ctx)),
    aviso: "Conta de custódia SIMULADA: representa o dinheiro em reais fora da rede.",
    movimentos: mov.rows,
    ordens_de_pagamento: ordens.rows,
  };
}
