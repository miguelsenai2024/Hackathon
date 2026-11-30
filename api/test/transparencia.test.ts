import assert from "node:assert/strict";
import { test } from "node:test";
import { transparencia } from "../src/transparencia.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, eventoPix, novoCtx, usuarioComCobranca } from "./ajuda.ts";

async function drenar(ctx: Parameters<typeof processarProxima>[0]) {
  while (await processarProxima(ctx)) {}
}

test("L1. prova de lastro: cotas em circulação × valor da cota = saldo da custódia", async () => {
  const ctx = await novoCtx();
  const vazio = await transparencia(ctx);
  assert.equal(vazio.registro.cotas_em_circulacao, 0);
  assert.equal(vazio.custodia.saldo_centavos, 0);

  const { cobranca } = await usuarioComCobranca(ctx, 3_000); // 3 cotas
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 3_000));
  await drenar(ctx);

  const t = await transparencia(ctx);
  assert.equal(t.registro.cotas_em_circulacao, 3);
  assert.equal(t.registro.investidores, 1);
  assert.equal(t.custodia.saldo_centavos, t.registro.cotas_em_circulacao * t.valor_cota_centavos);
});

test("L2. Pix com valor errado não vira cota nem lastro (entra e é devolvido)", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx, 2_000);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 1_900));
  await drenar(ctx);

  const t = await transparencia(ctx);
  assert.equal(t.registro.cotas_em_circulacao, 0);
  assert.equal(t.custodia.saldo_centavos, 0);
});

test("L3. a rota pública não expõe dados pessoais, só totais", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx, 1_000);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 1_000));
  await drenar(ctx);

  const json = JSON.stringify(await transparencia(ctx));
  assert.ok(!json.includes("@"), "não pode ter e-mail");
  assert.ok(!json.includes(cobranca.txid), "não pode ter id de pagamento");
});
