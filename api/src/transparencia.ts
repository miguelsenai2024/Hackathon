import { saldoCustodia } from "./verificador.ts";
import { type Ctx, valorCotaVigente } from "./pagamentos.ts";

/**
 * Prova de lastro: o que o NOSSO registro diz sobre o dinheiro e as cotas.
 * O site compara isso com o total de cotas lido DIRETO da rede (sem passar por aqui).
 * Se bater, cada cota tem dinheiro na conta de custódia por trás. Nada pessoal sai daqui: só totais.
 */
export async function transparencia(ctx: Ctx) {
  const n = async (sql: string) => (await ctx.db.query<{ n: number }>(sql)).rows[0].n;

  const emitidas = await n(
    "SELECT COALESCE(sum(cotas), 0)::int AS n FROM cobrancas WHERE estado = 'EMISSAO_CONFIRMADA'",
  );
  const resgatadas = await n("SELECT COALESCE(sum(cotas), 0)::int AS n FROM resgates WHERE estado = 'CONFIRMADO'");
  // já saíram da rede (ou estão saindo), mas o dinheiro ainda não saiu da custódia
  const emAndamentoCotas = await n("SELECT COALESCE(sum(cotas), 0)::int AS n FROM resgates WHERE estado = 'ENVIADO'");
  const aPagarCentavos = await n(
    `SELECT COALESCE(sum(r.valor_centavos), 0)::int AS n FROM resgates r
     LEFT JOIN ordens_pagamento o ON o.resgate_id = r.id
     WHERE r.estado = 'CONFIRMADO' AND (o.estado IS NULL OR o.estado <> 'PAGA_SIMULADA')`,
  );
  const investidores = await n(
    "SELECT count(DISTINCT usuario_id)::int AS n FROM cobrancas WHERE estado = 'EMISSAO_CONFIRMADA'",
  );

  const custodia = await saldoCustodia(ctx);
  const cota = await valorCotaVigente(ctx.db, new Date(), ctx.config.valorCotaCentavos);

  return {
    em: new Date().toISOString(),
    rede: ctx.rede.nome,
    contrato: ctx.config.contractAddress || null,
    valor_cota_centavos: cota,
    registro: {
      cotas_emitidas: emitidas,
      cotas_resgatadas: resgatadas,
      cotas_em_circulacao: emitidas - resgatadas,
      cotas_em_resgate: emAndamentoCotas,
      investidores,
    },
    custodia: {
      saldo_centavos: custodia.saldo_centavos,
      entradas_centavos: custodia.entradas_centavos,
      saidas_centavos: custodia.saidas_centavos,
      resgates_a_pagar_centavos: aPagarCentavos,
      aviso: "Conta de custódia SIMULADA: representa o dinheiro em reais fora da rede.",
    },
  };
}
