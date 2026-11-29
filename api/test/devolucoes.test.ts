import assert from "node:assert/strict";
import { test } from "node:test";
import { linhaDoTempo } from "../src/eventos.ts";
import { consultarCobranca } from "../src/pagamentos.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, eventoPix, novoCtx, usuarioComCobranca } from "./ajuda.ts";

const drenar = async (ctx: Parameters<typeof processarProxima>[0]) => {
  while (await processarProxima(ctx)) {}
};
const devolucoes = async (ctx: Awaited<ReturnType<typeof novoCtx>>, txid: string) =>
  (await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM devolucoes WHERE txid = $1", [txid])).rows[0].n;

test("D1. valor diferente: nenhuma cota, devolução do valor que REALMENTE entrou, mensagem honesta", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 9_900));
  assert.equal(r.corpo.resultado, "VALOR_DIVERGENTE");
  await drenar(ctx);

  const c = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(c.estado, "VALOR_DIVERGENTE");
  assert.equal(c.recibo, null);
  assert.equal(c.devolucao?.valor_centavos, 9_900);
  assert.equal(c.devolucao?.motivo, "VALOR_DIVERGENTE");
  assert.equal(c.devolucao?.estado, "DEVOLVIDA_SIMULADA");
  assert.match(c.devolucao!.aviso, /simulada/);
  assert.match(c.mensagem, /Recebemos R\$ 99,00, mas o combinado era R\$ 100,00/);
  assert.match(c.mensagem, /devolvemos R\$ 99,00/);
  assert.doesNotMatch(c.mensagem, /será devolvido/, "não promete o futuro: diz o que aconteceu");
  assert.equal(ctx.rede.emissoes.length, 0);

  const eventos = (await linhaDoTempo(ctx.db, cobranca.txid)).eventos.map((e) => e.evento);
  assert.ok(eventos.includes("DEVOLUCAO_SIMULADA"));
});

test("D2. Pix pago depois do vencimento: nenhuma cota e devolução registrada", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  const depois = new Date(new Date(cobranca.vence_em).getTime() + 1000).toISOString();
  assert.equal((await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000, { pago_em: depois }))).corpo.resultado, "VENCIDA");
  await drenar(ctx);
  const c = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(c.estado, "VENCIDA");
  assert.equal(c.devolucao?.motivo, "PAGO_APOS_VENCIMENTO");
  assert.equal(c.devolucao?.valor_centavos, 10_000);
  assert.match(c.mensagem, /depois do vencimento.*devolvemos R\$ 100,00/);
  assert.equal(ctx.rede.emissoes.length, 0);
});

test("D3. a TELA mostrou 'vencido', mas o banco diz que foi pago A TEMPO: as cotas saem", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  const pagoATempo = new Date(new Date(cobranca.vence_em).getTime() - 1000).toISOString();

  ctx.agora = () => Date.now() + 11 * 60 * 1000; // a pessoa olhou a tela depois do vencimento
  assert.equal((await consultarCobranca(ctx, cobranca.txid, usuario.id)).estado, "VENCIDA");

  // ...e só agora chega o aviso do banco (atrasado), dizendo que o pagamento foi antes de vencer
  ctx.agora = undefined;
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000, { pago_em: pagoATempo }));
  assert.equal(r.corpo.resultado, "ACEITO");
  await drenar(ctx);
  const c = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(c.estado, "EMISSAO_CONFIRMADA");
  assert.equal(c.devolucao, null);
  assert.equal(ctx.rede.emissoes.length, 1);
});

test("D4. a TELA mostrou 'vencido' e o pagamento foi MESMO depois: devolve (antes era ignorado em silêncio)", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  ctx.agora = () => Date.now() + 11 * 60 * 1000;
  await consultarCobranca(ctx, cobranca.txid, usuario.id); // vira VENCIDA na tela
  ctx.agora = undefined;

  const depois = new Date(new Date(cobranca.vence_em).getTime() + 30_000).toISOString();
  const r = await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000, { pago_em: depois }));
  assert.equal(r.corpo.resultado, "VENCIDA", "não pode ser IGNORADO: o dinheiro entrou");
  assert.equal(await devolucoes(ctx, cobranca.txid), 1);
  assert.equal(ctx.rede.emissoes.length, 0);
});

test("D5. aviso repetido do banco depois da devolução: ignorado, continua UMA devolução só", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx, 10_000);
  const ev = eventoPix(cobranca.txid, 9_900);
  await enviarWebhook(ctx, ev);
  assert.equal((await enviarWebhook(ctx, ev)).corpo.resultado, "REPETIDO");
  const outroId = await enviarWebhook(ctx, eventoPix(cobranca.txid, 9_900));
  assert.equal(outroId.corpo.resultado, "IGNORADO_VALOR_DIVERGENTE");
  // até um aviso com o valor CERTO depois disso não emite nem devolve de novo
  assert.equal((await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000))).corpo.resultado, "IGNORADO_VALOR_DIVERGENTE");
  await drenar(ctx);
  assert.equal(await devolucoes(ctx, cobranca.txid), 1);
  assert.equal(ctx.rede.emissoes.length, 0);
});

test("D6. Pix pago certinho não gera devolução", async () => {
  const ctx = await novoCtx();
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  await drenar(ctx);
  const c = await consultarCobranca(ctx, cobranca.txid, usuario.id);
  assert.equal(c.estado, "EMISSAO_CONFIRMADA");
  assert.equal(c.devolucao, null);
  assert.equal(await devolucoes(ctx, cobranca.txid), 0);
});
