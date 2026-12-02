import type { Db } from "./db.ts";

/**
 * Registro de eventos por pagamento (txid) ou resgate (id).
 * - Uma linha JSON por evento no console (fácil de filtrar: grep <txid>)
 * - E a mesma informação na tabela `eventos`, para montar a linha do tempo na tela/no vídeo.
 * Falha ao gravar o evento NUNCA derruba a operação principal.
 */
export async function registrar(
  ctx: { db: Db; config: { logsNoConsole: boolean } },
  ref: string,
  evento: string,
  detalhe: Record<string, unknown> = {},
) {
  if (ctx.config.logsNoConsole) {
    console.log(JSON.stringify({ em: new Date().toISOString(), ref, evento, ...detalhe }));
  }
  try {
    await ctx.db.query("INSERT INTO eventos (ref, evento, detalhe) VALUES ($1, $2, $3::jsonb)", [
      ref,
      evento,
      JSON.stringify(detalhe),
    ]);
  } catch (e) {
    console.error("[eventos] não consegui gravar o evento:", (e as Error).message);
  }
}

/** Linha do tempo de um pagamento + resumo que prova (ou não) que nada duplicou. */
export async function linhaDoTempo(db: Db, ref: string) {
  const r = await db.query<{ evento: string; detalhe: Record<string, unknown>; em: Date }>(
    "SELECT evento, detalhe, em FROM eventos WHERE ref = $1 ORDER BY id",
    [ref],
  );
  const conta = (nome: string) => r.rows.filter((e) => e.evento === nome).length;
  const avisos = r.rows.filter((e) => e.evento === "WEBHOOK");
  const inicio = r.rows[0] ? new Date(r.rows[0].em).getTime() : 0;
  return {
    resumo: {
      avisos_de_pagamento_recebidos: avisos.length,
      avisos_aceitos: avisos.filter((e) => e.detalhe.resultado === "ACEITO").length,
      avisos_ignorados_ou_repetidos: avisos.filter((e) => e.detalhe.resultado !== "ACEITO").length,
      emissoes_enviadas: conta("EMISSAO_ENVIADA"),
      emissoes_confirmadas: conta("EMISSAO_CONFIRMADA"),
    },
    eventos: r.rows.map((e): { evento: string; ms_desde_o_inicio: number; em: Date } & Record<string, unknown> => ({
      evento: e.evento,
      ms_desde_o_inicio: new Date(e.em).getTime() - inicio,
      em: e.em,
      ...e.detalhe,
    })),
  };
}
