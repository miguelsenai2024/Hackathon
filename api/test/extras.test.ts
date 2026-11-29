import assert from "node:assert/strict";
import { test } from "node:test";
import { linhaDoTempo } from "../src/eventos.ts";
import { saude } from "../src/saude.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, eventoPix, novoCtx, usuarioComCobranca } from "./ajuda.ts";

test("E1. linha do tempo da rajada: 10 avisos, 1 aceito, 1 emissão", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  await Promise.all(Array.from({ length: 10 }, () => enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000))));
  // assinatura falsa não entra na linha do tempo (não confiamos no txid de quem não se autenticou)
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000), { segredo: "golpista-golpista-golpista-golpista" });
  while (await processarProxima(ctx)) {}

  const l = await linhaDoTempo(ctx.db, cobranca.txid);
  assert.deepEqual(l.resumo, {
    avisos_de_pagamento_recebidos: 10,
    avisos_aceitos: 1,
    avisos_ignorados_ou_repetidos: 9,
    emissoes_enviadas: 1,
    emissoes_confirmadas: 1,
  });
  const ordem = l.eventos.map((e) => e.evento).filter((e) => e !== "WEBHOOK");
  assert.deepEqual(ordem, ["COBRANCA_CRIADA", "EMISSAO_ENVIADA", "EMISSAO_CONFIRMADA"]);
  const fim = l.eventos.at(-1)!;
  assert.ok(typeof fim.duracao_ms === "number" && fim.tx_hash);
  assert.ok(l.eventos.every((e, i, a) => i === 0 || e.ms_desde_o_inicio >= a[i - 1].ms_desde_o_inicio));
});

test("E2. rede fora do ar aparece na linha do tempo como atraso, depois como confirmação", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  ctx.rede.foraDoAr = true;
  await processarProxima(ctx);
  ctx.rede.foraDoAr = false;
  await ctx.db.query("UPDATE outbox SET proxima_tentativa_em = now() - interval '1 second'");
  while (await processarProxima(ctx)) {}
  const eventos = (await linhaDoTempo(ctx.db, cobranca.txid)).eventos.map((e) => e.evento);
  assert.ok(eventos.includes("EMISSAO_ATRASADA"));
  assert.equal(eventos.at(-1), "EMISSAO_CONFIRMADA");
});

test("S1. /saude mostra o gás e alerta quando está acabando", async () => {
  const ctx = await novoCtx();
  const ok = await saude(ctx);
  assert.equal(ok.ok, true);
  assert.equal(ok.banco, "ok");
  assert.equal((ok.gas as any).baixo, false);
  assert.equal((ok.gas as any).alerta, null);

  ctx.rede.gasWei = 1000n;
  const baixo = await saude(ctx);
  assert.equal((baixo.gas as any).baixo, true);
  assert.match((baixo.gas as any).alerta, /faucet/);

  ctx.rede.foraDoAr = true;
  const semRede = await saude(ctx);
  assert.equal(semRede.ok, true, "banco ok: a API continua de pé");
  assert.match((semRede.gas as any).erro, /Não consegui/);
});
