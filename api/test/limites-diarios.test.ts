import assert from "node:assert/strict";
import { test } from "node:test";
import { type Ctx, criarCobranca, inicioDoDiaSP } from "../src/pagamentos.ts";
import { minhaCarteira, previaResgate } from "../src/resgates.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, eventoPix, logar, novoCtx } from "./ajuda.ts";

/** Contexto com os limites REAIS: R$ 10.000/dia para investir e R$ 5.000/dia para resgatar. */
async function comLimitesReais() {
  const ctx = await novoCtx(10);
  ctx.config = { ...ctx.config, limiteDiarioInvestimentoCentavos: 1_000_000, limiteDiarioResgateCentavos: 500_000 };
  const { usuario } = await logar(ctx, "bia@example.com");
  return { ctx, usuario };
}

const erroLimite = (padrao: RegExp) => (e: any) => e.http === 400 && e.codigo === "LIMITE_DIARIO" && padrao.test(e.message);

test("LD1. investimento: até R$ 10.000 por dia; a mensagem diz quanto ainda dá", async () => {
  const { ctx, usuario } = await comLimitesReais();
  await criarCobranca(ctx, usuario.id, 600_000);
  await assert.rejects(criarCobranca(ctx, usuario.id, 500_000), erroLimite(/ainda pode investir R\$ 4\.000,00/));
  await criarCobranca(ctx, usuario.id, 400_000); // exatamente o que sobrou
  await assert.rejects(criarCobranca(ctx, usuario.id, 1_000), erroLimite(/atingiu o limite de R\$ 10\.000,00/));
});

test("LD2. Pix vencido ou com valor errado não consome o limite", async () => {
  const { ctx, usuario } = await comLimitesReais();
  const c = await criarCobranca(ctx, usuario.id, 1_000_000);
  await enviarWebhook(ctx, eventoPix(c.txid, 999_000)); // valor errado → devolvido
  await criarCobranca(ctx, usuario.id, 1_000_000); // o limite voltou
});

test("LD3. no dia seguinte (São Paulo) o limite renova", async () => {
  const { ctx, usuario } = await comLimitesReais();
  await criarCobranca(ctx, usuario.id, 1_000_000);
  await assert.rejects(criarCobranca(ctx, usuario.id, 1_000), erroLimite(/limite/));
  const amanha = inicioDoDiaSP(Date.now()).getTime() + 86_400_000 + 60_000;
  ctx.agora = () => amanha;
  await criarCobranca(ctx, usuario.id, 1_000);
});

test("LD4. dois Pix pedidos AO MESMO TEMPO não furam o limite juntos", async () => {
  const { ctx, usuario } = await comLimitesReais();
  const r = await Promise.allSettled([criarCobranca(ctx, usuario.id, 600_000), criarCobranca(ctx, usuario.id, 600_000)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
});

async function comCotas(ctx: Ctx, usuarioId: string, centavos: number) {
  const c = await criarCobranca(ctx, usuarioId, centavos);
  await enviarWebhook(ctx, eventoPix(c.txid, centavos));
  while (await processarProxima(ctx)) {}
}

test("LD5. resgate: até R$ 5.000 por dia; a carteira mostra o que ainda dá", async () => {
  const { ctx, usuario } = await comLimitesReais();
  await comCotas(ctx, usuario.id, 1_000_000); // 1000 cotas
  await previaResgate(ctx, usuario, 300); // R$ 3.000 (pedido aguardando já reserva o limite)
  await assert.rejects(previaResgate(ctx, usuario, 300), erroLimite(/ainda pode resgatar até 200 cotas \(R\$ 2\.000,00\)/));
  const w = await minhaCarteira(ctx, usuario);
  assert.equal(w.limites_hoje.resgate.usado_centavos, 300_000);
  assert.equal(w.limites_hoje.resgate.disponivel_centavos, 200_000);
  assert.equal(w.limites_hoje.investimento.usado_centavos, 1_000_000);
  assert.equal(w.cotas_disponiveis_para_resgate, 200, "o máximo do campo já respeita o limite do dia");
});

test("LD6. pedido de resgate que expirou devolve o limite", async () => {
  const { ctx, usuario } = await comLimitesReais();
  await comCotas(ctx, usuario.id, 1_000_000);
  await previaResgate(ctx, usuario, 500);
  await assert.rejects(previaResgate(ctx, usuario, 1), erroLimite(/limite/));
  const daqui11min = Date.now() + 11 * 60_000;
  // só faz sentido se ainda for o mesmo dia em São Paulo
  if (inicioDoDiaSP(daqui11min).getTime() === inicioDoDiaSP(Date.now()).getTime()) {
    ctx.agora = () => daqui11min;
    await previaResgate(ctx, usuario, 500);
  }
});
