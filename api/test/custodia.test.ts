import assert from "node:assert/strict";
import { test } from "node:test";
import { linhaDoTempo } from "../src/eventos.ts";
import type { Ctx } from "../src/pagamentos.ts";
import { confirmarResgate, consultarResgate, previaResgate } from "../src/resgates.ts";
import { ordemDoResgate, saldoCustodia, verificarEPagar, verificarPendentes } from "../src/verificador.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, eventoPix, novoCtx, usuarioComCobranca } from "./ajuda.ts";

/** Maria com 10 cotas emitidas (R$ 100 na custódia) e um pedido de resgate de 4 já assinado e queimado na rede. */
async function resgateConfirmado(opcoes: { verificarNaHora?: boolean } = {}) {
  const ctx = await novoCtx(10);
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  while (await processarProxima(ctx)) {}
  const p = await previaResgate(ctx, usuario, 4);
  if (opcoes.verificarNaHora === false) {
    // simula "o servidor caiu logo depois da queima": o verificador ainda não rodou
    const original = ctx.rede.lerResgate.bind(ctx.rede);
    ctx.rede.lerResgate = async () => {
      throw new Error("caiu");
    };
    await confirmarResgate(ctx, usuario, p.id);
    ctx.rede.lerResgate = original;
  } else {
    await confirmarResgate(ctx, usuario, p.id);
  }
  return { ctx, usuario, resgateId: p.id };
}

const custodia = async (ctx: Ctx) => (await saldoCustodia(ctx)).saldo_centavos;

test("C1. Pix pago entra na custódia; resgate verificado na rede libera o pagamento (R$ 100 → R$ 60)", async () => {
  const { ctx, usuario, resgateId } = await resgateConfirmado();
  const r = await consultarResgate(ctx, usuario, resgateId);
  assert.equal(r.estado, "CONFIRMADO");
  assert.equal(r.pagamento?.estado, "PAGA_SIMULADA");
  assert.match(r.mensagem!, /Conferimos o registro e liberamos R\$ 40,00/);
  assert.equal(r.pagamento?.verificacoes.length, 8);
  assert.ok(r.pagamento!.verificacoes.every((v) => v.ok), JSON.stringify(r.pagamento!.verificacoes));
  assert.equal(await custodia(ctx), 6_000);

  const eventos = (await linhaDoTempo(ctx.db, resgateId)).eventos.map((e) => e.evento);
  assert.ok(eventos.includes("VERIFICACAO_NA_REDE"));
  assert.equal(eventos.at(-1), "PAGAMENTO_LIBERADO_SIMULADO");
});

test("C2. idempotente: verificar de novo, consultar várias vezes ou varrer não paga duas vezes", async () => {
  const { ctx, usuario, resgateId } = await resgateConfirmado();
  const primeira = await ordemDoResgate(ctx, resgateId);
  await Promise.all([verificarEPagar(ctx, resgateId), verificarEPagar(ctx, resgateId), verificarPendentes(ctx)]);
  await consultarResgate(ctx, usuario, resgateId);
  assert.equal((await ordemDoResgate(ctx, resgateId))?.id, primeira?.id);
  const saidas = await ctx.db.query("SELECT 1 FROM custodia_movimentos WHERE tipo = 'SAIDA_RESGATE'");
  assert.equal(saidas.rowCount, 1);
  assert.equal(await custodia(ctx), 6_000);
});

test("C3. servidor caiu depois da queima: a varredura do worker termina o pagamento", async () => {
  const { ctx, resgateId } = await resgateConfirmado({ verificarNaHora: false });
  assert.equal(await ordemDoResgate(ctx, resgateId), null, "nada pago enquanto a rede não foi conferida");
  assert.equal(await custodia(ctx), 10_000);
  assert.equal(await verificarPendentes(ctx), 1);
  assert.equal((await ordemDoResgate(ctx, resgateId))?.estado, "PAGA_SIMULADA");
  assert.equal(await custodia(ctx), 6_000);
});

/** Adultera algo ANTES do verificador rodar e confere que ele RETÉM o pagamento pela regra certa. */
async function retidoPor(
  adulterar: (ctx: Ctx & { rede: any }, ids: { usuarioId: string; resgateId: string; hash: string }) => Promise<void>,
  regra: RegExp,
  saldoEsperado = 10_000,
) {
  const { ctx, usuario, resgateId } = await resgateConfirmado({ verificarNaHora: false });
  const hash = (await ctx.db.query<{ tx_hash: string }>("SELECT tx_hash FROM resgates WHERE id = $1", [resgateId])).rows[0].tx_hash;
  await adulterar(ctx, { usuarioId: usuario.id, resgateId, hash });
  const ordem = await verificarEPagar(ctx, resgateId);
  assert.equal(ordem?.estado, "RECUSADA");
  assert.match(ordem!.motivo!, regra);
  assert.equal(await custodia(ctx), saldoEsperado, "nenhum real saiu da custódia por causa do resgate");
  const r = await consultarResgate(ctx, usuario, resgateId);
  assert.equal(r.pagamento?.estado, "RECUSADA");
  assert.match(r.mensagem!, /retido para análise/);
  return ordem!;
}

test("C4. evento na rede é de OUTRA carteira (não é o cotista certo): pagamento retido", async () => {
  await retidoPor(async (ctx, { hash }) => {
    ctx.rede.provasResgate.get(hash)!.titular = "0x000000000000000000000000000000000000dEaD";
  }, /cotista certo/);
});

test("C5. quantidade ou mensagem na rede diferente do pedido: pagamento retido", async () => {
  await retidoPor(async (ctx, { hash }) => {
    ctx.rede.provasResgate.get(hash)!.quantidade = 9;
  }, /Quantidade e mensagem/);
  await retidoPor(async (ctx, { hash }) => {
    ctx.rede.provasResgate.get(hash)!.mensagem = "Autorizo o resgate de 9 cotas";
  }, /Quantidade e mensagem/);
});

test("C6. valor no pedido não bate com a cota vigente: pagamento retido", async () => {
  await retidoPor(async (ctx, { resgateId }) => {
    await ctx.db.query("UPDATE resgates SET valor_centavos = 9999 WHERE id = $1", [resgateId]);
  }, /cota vigente/);
});

test("C7. cota mudou de valor ANTES do resgate na rede: vale o valor vigente na hora do bloco", async () => {
  await retidoPor(async (ctx) => {
    // valor da cota passou a R$ 12 antes do bloco do resgate: R$ 40 por 4 cotas não bate mais
    await ctx.db.query("INSERT INTO valor_cota (vigente_desde, centavos) VALUES (now() - interval '1 hour', 1200)");
  }, /cota vigente/);
});

test("C8. conta bloqueada não é elegível: pagamento retido", async () => {
  await retidoPor(async (ctx, { usuarioId }) => {
    await ctx.db.query("UPDATE usuarios SET bloqueado = true WHERE id = $1", [usuarioId]);
  }, /elegível/);
});

test("C9. custódia sem saldo: pagamento retido", async () => {
  await retidoPor(async (ctx) => {
    // sobra R$ 1,00 na custódia; o resgate pede R$ 40,00
    await ctx.db.query("INSERT INTO custodia_movimentos (tipo, ref, valor_centavos) VALUES ('SAIDA_DEVOLUCAO', 'saque-x', 9900)");
  }, /Saldo na conta de custódia/, 100);
});

test("C10. evento vindo de OUTRO contrato (falsificado): pagamento retido", async () => {
  await retidoPor(async (ctx) => {
    const original = ctx.rede.lerResgate.bind(ctx.rede);
    ctx.rede.lerResgate = async (h: string) => ({ ...(await original(h)), contratos: ["0x1111111111111111111111111111111111111111"] });
  }, /contrato oficial/);
});

test("C11. rede fora do ar na hora de conferir: não paga nem recusa, espera e tenta depois", async () => {
  const { ctx, resgateId } = await resgateConfirmado({ verificarNaHora: false });
  ctx.rede.foraDoAr = true;
  assert.equal(await verificarEPagar(ctx, resgateId), null);
  assert.equal(await ordemDoResgate(ctx, resgateId), null);
  ctx.rede.foraDoAr = false;
  assert.equal((await verificarEPagar(ctx, resgateId))?.estado, "PAGA_SIMULADA");
});

test("C12. extrato: Pix aceito entra, devolução entra e sai; webhook repetido não duplica lançamento", async () => {
  const ctx = await novoCtx();
  const { cobranca } = await usuarioComCobranca(ctx, 10_000);
  const ev = eventoPix(cobranca.txid, 10_000);
  await enviarWebhook(ctx, ev);
  await enviarWebhook(ctx, ev);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  const { cobranca: c2 } = await usuarioComCobranca(ctx, 5_000);
  await enviarWebhook(ctx, eventoPix(c2.txid, 4_900)); // valor errado → devolução
  const s = await saldoCustodia(ctx);
  assert.deepEqual(s, { entradas_centavos: 10_000 + 4_900, saidas_centavos: 4_900, saldo_centavos: 10_000 });
});
