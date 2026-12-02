import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ctx } from "../src/pagamentos.ts";
import { confirmarResgate, consultarResgate, minhaCarteira, previaResgate } from "../src/resgates.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, eventoPix, logar, novoCtx, usuarioComCobranca } from "./ajuda.ts";

/** Usuária com 10 cotas já emitidas na rede. */
async function comDezCotas() {
  const ctx = await novoCtx(10);
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  while (await processarProxima(ctx)) {}
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10);
  return { ctx, usuario };
}

async function outroUsuario(ctx: Ctx, email: string) {
  return (await logar(ctx, email)).usuario;
}

test("R1. caminho feliz: lê a mensagem, confirma, 4 cotas queimadas (10 → 6)", async () => {
  const { ctx, usuario } = await comDezCotas();

  const previa = await previaResgate(ctx, usuario, 4);
  assert.equal(previa.estado, "AGUARDANDO_CONFIRMACAO");
  assert.match(previa.mensagem_para_assinar, /resgate de 4 cotas/);
  assert.match(previa.mensagem_para_assinar, /R\$ 40,00/);
  assert.match(previa.mensagem_para_assinar, /maria@example\.com/);
  assert.doesNotMatch(previa.mensagem_para_assinar, /blockchain|gás|token|carteira|wallet/i);
  assert.equal(previa.recibo, null);
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10, "nada queima só com a prévia");

  const r = await confirmarResgate(ctx, usuario, previa.id);
  assert.equal(r.estado, "CONFIRMADO");
  assert.equal(r.recibo?.cotas, 4);
  assert.equal(r.recibo?.valor_centavos, 4_000);
  assert.ok(r.recibo?.tx_hash);
  assert.equal(r.recibo?.comprovante_url, null, "rede falsa não tem link público");
  assert.equal(await ctx.rede.saldo(usuario.carteira), 6);
  assert.equal(ctx.rede.resgates.length, 1);

  const carteira = await minhaCarteira(ctx, usuario);
  assert.equal(carteira.cotas, 6);
  assert.equal(carteira.valor_centavos, 6_000);
  assert.deepEqual(
    carteira.historico.map((h: any) => h.tipo),
    ["RESGATE", "INVESTIMENTO"],
  );
});

test("R2. confirmar duas vezes (ou ao mesmo tempo) queima uma vez só", async () => {
  const { ctx, usuario } = await comDezCotas();
  const previa = await previaResgate(ctx, usuario, 4);
  const [a, b] = await Promise.all([
    confirmarResgate(ctx, usuario, previa.id),
    confirmarResgate(ctx, usuario, previa.id),
  ]);
  const c = await confirmarResgate(ctx, usuario, previa.id);
  for (const r of [a, b, c]) assert.ok(["CONFIRMADO", "ENVIADO"].includes(r.estado));
  assert.equal((await consultarResgate(ctx, usuario, previa.id)).estado, "CONFIRMADO");
  assert.equal(ctx.rede.resgates.length, 1);
  assert.equal(await ctx.rede.saldo(usuario.carteira), 6);
});

test("R3. saldo insuficiente dá 400 com mensagem clara", async () => {
  const { ctx, usuario } = await comDezCotas();
  await assert.rejects(previaResgate(ctx, usuario, 11), (e: any) => {
    assert.equal(e.http, 400);
    assert.equal(e.codigo, "SALDO_INSUFICIENTE");
    assert.match(e.message, /até 10 cotas/);
    return true;
  });
  await assert.rejects(previaResgate(ctx, usuario, 0), /quantas cotas/);
  await assert.rejects(previaResgate(ctx, usuario, 2.5), /quantas cotas/);
});

test("R4. prévia expirada vira EXPIRADO e não queima nada", async () => {
  const { ctx, usuario } = await comDezCotas();
  const previa = await previaResgate(ctx, usuario, 4);
  ctx.agora = () => Date.now() + 11 * 60 * 1000;
  const r = await confirmarResgate(ctx, usuario, previa.id);
  assert.equal(r.estado, "EXPIRADO");
  assert.equal(r.falha, true);
  assert.equal(ctx.rede.resgates.length, 0);
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10);
});

test("R5. rede fora do ar: vira FALHOU, nunca sucesso, e as cotas continuam com a pessoa", async () => {
  const { ctx, usuario } = await comDezCotas();
  const previa = await previaResgate(ctx, usuario, 4);
  ctx.rede.foraDoAr = true;
  const r = await confirmarResgate(ctx, usuario, previa.id);
  assert.equal(r.estado, "FALHOU");
  assert.equal(r.recibo, null);
  assert.match(r.mensagem!, /continuam com você/);
  ctx.rede.foraDoAr = false;
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10);
  assert.equal(ctx.rede.resgates.length, 0);

  // e dá para tentar de novo com um pedido novo
  const nova = await previaResgate(ctx, usuario, 4);
  assert.equal((await confirmarResgate(ctx, usuario, nova.id)).estado, "CONFIRMADO");
  assert.equal(await ctx.rede.saldo(usuario.carteira), 6);
});

test("R6. outra pessoa não consegue ver nem confirmar o resgate alheio (404)", async () => {
  const { ctx, usuario } = await comDezCotas();
  const previa = await previaResgate(ctx, usuario, 4);
  const golpista = await outroUsuario(ctx, "golpista@example.com");
  for (const f of [confirmarResgate, consultarResgate]) {
    await assert.rejects(f(ctx, golpista, previa.id), (e: any) => e.http === 404);
  }
  await assert.rejects(confirmarResgate(ctx, golpista, "nao-e-um-uuid"), (e: any) => e.http === 404);
  assert.equal((await consultarResgate(ctx, usuario, previa.id)).estado, "AGUARDANDO_CONFIRMACAO");
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10);
});

test("R7. cotas em resgate não podem ser resgatadas de novo enquanto ele está em andamento", async () => {
  const { ctx, usuario } = await comDezCotas();
  const a = await previaResgate(ctx, usuario, 8);
  // força o pedido A a ficar ENVIADO (ex.: rede lenta)
  await ctx.db.query("UPDATE resgates SET estado = 'ENVIADO' WHERE id = $1", [a.id]);
  await assert.rejects(previaResgate(ctx, usuario, 3), /até 2 cotas/);
});
