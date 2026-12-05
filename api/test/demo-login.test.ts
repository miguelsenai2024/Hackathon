import assert from "node:assert/strict";
import { test } from "node:test";
import { entrarModoTeste } from "../src/login.ts";
import { usuarioDaSessao } from "../src/pagamentos.ts";
import { minhaCarteira } from "../src/resgates.ts";
import { saldoCustodia } from "../src/verificador.ts";
import { processarProxima } from "../src/worker.ts";
import { novoCtx } from "./ajuda.ts";

const SEED = ["pix_demo_visitante_01", "pix_demo_visitante_02", "pix_demo_visitante_03"];

async function estados(ctx: Awaited<ReturnType<typeof novoCtx>>) {
  const r = await ctx.db.query<{ txid: string; estado: string }>(
    "SELECT txid, estado FROM cobrancas WHERE txid = ANY($1) ORDER BY txid",
    [SEED],
  );
  return r.rows.map((x) => x.estado);
}

test("D1. entrar sem conta responde mesmo com a rede fora do ar e não inventa emissão", async () => {
  const ctx = await novoCtx(10);
  ctx.rede.foraDoAr = true;

  const inicio = Date.now();
  const sessao = await entrarModoTeste(ctx);
  assert.ok(Date.now() - inicio < 2_000, "o login não espera a rede");
  assert.ok(await usuarioDaSessao(ctx, sessao.token), "sessão válida");

  assert.deepEqual(await estados(ctx), ["PAGAMENTO_CONFIRMADO", "PAGAMENTO_CONFIRMADO", "PAGAMENTO_CONFIRMADO"]);
  assert.equal(ctx.rede.emissoes.length, 0, "nada foi marcado como emitido sem a rede confirmar");
  const tarefas = (await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM outbox WHERE txid = ANY($1)", [SEED]))
    .rows[0].n;
  assert.equal(tarefas, 3, "uma tarefa de emissão por item do histórico");
  assert.equal((await saldoCustodia(ctx)).entradas_centavos, 18 * 1000, "custódia recebe as entradas junto");
});

test("D2. quando a rede volta, o worker emite o histórico uma única vez", async () => {
  const ctx = await novoCtx(10);
  ctx.rede.foraDoAr = true;
  await entrarModoTeste(ctx);
  await processarProxima(ctx); // falha com a rede fora: vira atraso, não sucesso
  assert.ok((await estados(ctx)).includes("EMISSAO_ATRASADA"));

  ctx.rede.foraDoAr = false;
  await ctx.db.query("UPDATE outbox SET proxima_tentativa_em = now() - interval '1 second'");
  while (await processarProxima(ctx)) {}
  assert.deepEqual(await estados(ctx), ["EMISSAO_CONFIRMADA", "EMISSAO_CONFIRMADA", "EMISSAO_CONFIRMADA"]);
  assert.equal(ctx.rede.emissoes.length, 3);

  // segundo acesso sem conta: mesma conta, nenhum histórico novo, nenhuma emissão nova
  const s2 = await entrarModoTeste(ctx);
  while (await processarProxima(ctx)) {}
  assert.equal(ctx.rede.emissoes.length, 3);
  const u = (await usuarioDaSessao(ctx, s2.token))!;
  assert.equal(await ctx.rede.saldo(u.carteira), 18);
  const c = await minhaCarteira(ctx, u);
  assert.equal(c.cotas, 18);
});

test("D3. dois acessos sem conta ao mesmo tempo agendam o histórico uma vez só", async () => {
  const ctx = await novoCtx(10);
  await Promise.all([entrarModoTeste(ctx), entrarModoTeste(ctx), entrarModoTeste(ctx)]);
  const n = (await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM outbox WHERE txid = ANY($1)", [SEED])).rows[0].n;
  assert.equal(n, 3);
  while (await processarProxima(ctx)) {}
  assert.equal(ctx.rede.emissoes.length, 3);
});
