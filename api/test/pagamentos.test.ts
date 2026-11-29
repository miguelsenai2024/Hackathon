import assert from "node:assert/strict";
import { test } from "node:test";
import { paymentIdDe } from "../src/chain.ts";
import { consultarCobranca } from "../src/pagamentos.ts";
import { processarProxima } from "../src/worker.ts";
import { SEGREDO, contar, enviarWebhook, estado, eventoPix, novoCtx, usuarioComCobranca } from "./ajuda.ts";

/** Roda o worker até não haver mais nada para fazer agora. */
async function drenar(ctx: Parameters<typeof processarProxima>[0]) {
  while (await processarProxima(ctx)) {}
}

test("1. caminho feliz: Pix pago → cotas emitidas → recibo", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  assert.equal(cobranca.cotas, 10);
  assert.equal(cobranca.recibo, null);

  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  assert.equal(r.corpo.resultado, "ACEITO");
  await drenar(ctx);

  const final = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(final.estado, "EMISSAO_CONFIRMADA");
  assert.ok(final.recibo?.tx_hash);
  assert.equal(final.recibo?.cotas, 10);
  assert.ok(final.duracao_ms! >= 0 && final.duracao_ms! < 60_000);
  assert.equal(ctx.rede.emissoes.length, 1);
  assert.equal(ctx.rede.emissoes[0].para, usuario.carteira);
});

test("2. o mesmo webhook duas vezes emite uma vez só", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  const ev = eventoPix(cobranca.txid, 10_000);
  assert.equal((await enviarWebhook(ctx, ev)).corpo.resultado, "ACEITO");
  assert.equal((await enviarWebhook(ctx, ev)).corpo.resultado, "REPETIDO");
  await drenar(ctx);
  assert.equal(await contar(ctx, "outbox", cobranca.txid), 1);
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("3. dez webhooks diferentes ao mesmo tempo para o mesmo Pix → uma emissão", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  const rs = await Promise.all(Array.from({ length: 10 }, () => enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000))));
  assert.equal(rs.filter((r) => r.corpo.resultado === "ACEITO").length, 1);
  await Promise.all([drenar(ctx), drenar(ctx), drenar(ctx)]); // três workers concorrendo
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("4. assinatura falsa é rejeitada e não muda nada", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000), { segredo: "outro-segredo-qualquer-com-32-chars!!" });
  assert.equal(r.http, 401);
  assert.equal(r.corpo.resultado, "ASSINATURA_INVALIDA");
  assert.equal((await estado(ctx, cobranca.txid)).estado, "COBRANCA_CRIADA");
  assert.equal(await contar(ctx, "outbox", cobranca.txid), 0);
});

test("5. replay: aviso autêntico mas antigo é rejeitado", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000), { ts: Math.floor(Date.now() / 1000) - 600 });
  assert.equal(r.http, 401);
  assert.equal(r.corpo.resultado, "REPLAY_OU_RELOGIO");
  assert.equal((await estado(ctx, cobranca.txid)).estado, "COBRANCA_CRIADA");
});

test("6. valor divergente não emite", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx, 10_000);
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 9_900));
  assert.equal(r.corpo.resultado, "VALOR_DIVERGENTE");
  await drenar(ctx);
  assert.equal((await estado(ctx, cobranca.txid)).estado, "VALOR_DIVERGENTE");
  assert.equal(ctx.rede.emissoes.length, 0);
});

test("7. Pix pago depois do vencimento não emite", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  const depois = new Date(new Date(cobranca.vence_em).getTime() + 1000).toISOString();
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000, { pago_em: depois }));
  assert.equal(r.corpo.resultado, "VENCIDA");
  await drenar(ctx);
  assert.equal(ctx.rede.emissoes.length, 0);
});

test("7b. cobrança vencida aparece como VENCIDA para quem consulta", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx);
  ctx.agora = () => Date.now() + 11 * 60 * 1000;
  const c = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(c.estado, "VENCIDA");
  assert.equal(c.falha, true);
});

test("8a. servidor cai DEPOIS de transmitir: ao voltar, reconcilia sem duplicar", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));

  // o "processo" morre enquanto espera a confirmação
  const aguardarOriginal = ctx.rede.aguardar.bind(ctx.rede);
  ctx.rede.aguardar = async () => {
    throw new Error("processo morreu");
  };
  await processarProxima(ctx).catch(() => {});
  ctx.rede.aguardar = aguardarOriginal;

  // simula reinício: a tarefa fica disponível de novo
  await ctx.db.query("UPDATE outbox SET status = 'PROCESSANDO', reservado_em = now() - interval '5 minutes'");
  await new Promise((r) => setTimeout(r, 50)); // a rede minera
  await drenar(ctx);

  assert.equal((await estado(ctx, cobranca.txid)).estado, "EMISSAO_CONFIRMADA");
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("8b. servidor cai ANTES de transmitir (hash gravado, nada na rede): refaz uma vez", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));

  const transmitirOriginal = ctx.rede.transmitir.bind(ctx.rede);
  ctx.rede.transmitir = async () => {
    throw new Error("processo morreu");
  };
  await processarProxima(ctx);
  ctx.rede.transmitir = transmitirOriginal;
  assert.ok((await estado(ctx, cobranca.txid)).tx_hash, "hash gravado antes de transmitir");

  await ctx.db.query("UPDATE outbox SET proxima_tentativa_em = now() - interval '1 second'");
  await drenar(ctx);
  assert.equal((await estado(ctx, cobranca.txid)).estado, "EMISSAO_CONFIRMADA");
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("8c. contrato já registrou o pagamento: só atualiza o banco", async () => {
  const ctx = await novoCtx(0);
  const { usuario, cobranca } = await usuarioComCobranca(ctx);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  // alguém (ex.: worker antigo) já emitiu na rede, mas o banco não ficou sabendo
  const tx = await ctx.rede.prepararEmissao(paymentIdDe(cobranca.txid), usuario.carteira, 10);
  await ctx.rede.transmitir(tx);
  await drenar(ctx);
  assert.equal((await estado(ctx, cobranca.txid)).tx_hash, tx.hash);
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("9. rede fora do ar: nunca vira sucesso, e termina quando a rede volta", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));

  ctx.rede.foraDoAr = true;
  await drenar(ctx);
  const durante = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(durante.estado, "EMISSAO_ATRASADA");
  assert.equal(durante.recibo, null);
  assert.equal(durante.concluida, false);

  ctx.rede.foraDoAr = false;
  await ctx.db.query("UPDATE outbox SET proxima_tentativa_em = now() - interval '1 second'");
  await drenar(ctx);
  assert.equal((await estado(ctx, cobranca.txid)).estado, "EMISSAO_CONFIRMADA");
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("10. aviso fora de ordem (Pix já pago, outro evento) é ignorado", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  await drenar(ctx);
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 5_000));
  assert.equal(r.corpo.resultado, "IGNORADO_EMISSAO_CONFIRMADA");
  assert.equal((await estado(ctx, cobranca.txid)).estado, "EMISSAO_CONFIRMADA");
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("11. txid inexistente e corpo malformado", async () => {
  const ctx = await novoCtx();
  const r = await enviarWebhook(ctx, eventoPix("X".repeat(32), 10_000));
  assert.equal(r.http, 404);
  const r2 = await enviarWebhook(ctx, { oi: "golpe" });
  assert.equal(r2.http, 400);
  assert.ok(SEGREDO);
});

test("12. valor inválido na cobrança", async () => {
  const ctx = await novoCtx();
  await assert.rejects(usuarioComCobranca(ctx, 1550), /múltiplos/);
});
