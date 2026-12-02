import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { criarApp } from "../src/app.ts";
import { paymentIdDe } from "../src/chain.ts";
import { Limitador } from "../src/limites.ts";
import type { Ctx } from "../src/pagamentos.ts";
import { confirmarResgate, previaResgate } from "../src/resgates.ts";
import { processarProxima } from "../src/worker.ts";
import { enviarWebhook, estado, eventoPix, logar, novoCtx, usuarioComCobranca } from "./ajuda.ts";

/** Sobe a API de verdade (HTTP) numa porta livre. */
async function subir(ctx: Ctx) {
  let porta = 0;
  const srv = criarApp(ctx, () => `http://127.0.0.1:${porta}`).listen(0);
  await new Promise((r) => srv.once("listening", r));
  porta = (srv.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${porta}`;
  const post = async (caminho: string, corpo: object, token?: string) => {
    const r = await fetch(url + caminho, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(corpo),
    });
    return { status: r.status, retryAfter: r.headers.get("retry-after"), corpo: (await r.json()) as any };
  };
  return { post, fechar: () => new Promise((r) => srv.close(r)) };
}

// ------------------------------------------------------------------ limites

test("T1. limitador: conta por chave e libera quando a janela vira", () => {
  const l = new Limitador();
  let t = 1_000_000;
  l.agora = () => t;
  for (let i = 0; i < 3; i++) assert.equal(l.tentar("a", 3, 60_000).ok, true);
  const bloqueado = l.tentar("a", 3, 60_000);
  assert.equal(bloqueado.ok, false);
  assert.equal(bloqueado.liberaEmS, 60);
  assert.equal(l.tentar("b", 3, 60_000).ok, true, "outra chave não é afetada");
  t += 60_000;
  assert.equal(l.tentar("a", 3, 60_000).ok, true, "janela nova libera");
});

test("T2. HTTP: um IP pedindo códigos de login em loop é barrado no 11º (429 + Retry-After)", async () => {
  const ctx = await novoCtx();
  const api = await subir(ctx);
  try {
    for (let i = 0; i < 10; i++) {
      const r = await api.post("/login", { email: `pessoa${i}@example.com` });
      assert.equal(r.status, 200, `pedido ${i + 1}`);
    }
    const r = await api.post("/login", { email: "mais.uma@example.com" });
    assert.equal(r.status, 429);
    assert.equal(r.corpo.erro, "MUITOS_PEDIDOS");
    assert.match(r.corpo.mensagem, /Tente de novo em \d+ minutos?/);
    assert.ok(Number(r.retryAfter) > 0);
  } finally {
    await api.fechar();
  }
});

test("T3. HTTP: uma pessoa não consegue criar Pix sem parar (gastaria o gás do servidor)", async () => {
  const ctx = await novoCtx();
  const { token } = await logar(ctx, "bia@example.com");
  const api = await subir(ctx);
  try {
    for (let i = 0; i < 10; i++) assert.equal((await api.post("/cobrancas", { valor_centavos: 1000 }, token)).status, 201);
    const r = await api.post("/cobrancas", { valor_centavos: 1000 }, token);
    assert.equal(r.status, 429);
    // outra pessoa (mesmo IP da demo) ainda consegue: o limite por IP é maior
    const { token: t2 } = await logar(ctx, "carla@example.com");
    assert.equal((await api.post("/cobrancas", { valor_centavos: 1000 }, t2)).status, 201);
  } finally {
    await api.fechar();
  }
});

test("T4. HTTP: simulador do Pix também tem limite por pessoa", async () => {
  const ctx = await novoCtx();
  const { token } = await logar(ctx, "bia@example.com");
  const api = await subir(ctx);
  try {
    const c = (await api.post("/cobrancas", { valor_centavos: 1000 }, token)).corpo;
    for (let i = 0; i < 20; i++) {
      const r = await api.post(`/demo/pix/${c.txid}/pagar`, { cenario: "assinatura_falsa" }, token);
      assert.equal(r.status, 200, `pedido ${i + 1}`);
    }
    assert.equal((await api.post(`/demo/pix/${c.txid}/pagar`, { cenario: "normal" }, token)).status, 429);
  } finally {
    await api.fechar();
  }
});

// ------------------------------------------------------------------ guarda de gás

test("G1. gás crítico: recusa NOVOS Pix e resgates, mas termina os que já foram pagos", async () => {
  const ctx = await novoCtx(10);
  const { usuario, cobranca } = await usuarioComCobranca(ctx);
  const { token } = await logar(ctx, "maria@example.com");
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000)); // já pago

  ctx.rede.gasWei = 1n; // carteira do servidor quase vazia
  const api = await subir(ctx);
  try {
    const novo = await api.post("/cobrancas", { valor_centavos: 1000 }, token);
    assert.equal(novo.status, 503);
    assert.equal(novo.corpo.erro, "SERVICO_PAUSADO");
    assert.doesNotMatch(novo.corpo.mensagem, /gás|gas|blockchain|ETH/i, "sem jargão para o cliente");
    assert.equal((await api.post("/resgates", { cotas: 1 }, token)).status, 503);
  } finally {
    await api.fechar();
  }
  while (await processarProxima(ctx)) {}
  assert.equal((await estado(ctx, cobranca.txid)).estado, "EMISSAO_CONFIRMADA", "o Pix já pago foi honrado");
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10);
});

// ------------------------------------------------------------------ fila única da carteira do servidor

test("F1. o detector funciona: duas transações montadas ao mesmo tempo SEM a fila se sobrepõem", async () => {
  const ctx = await novoCtx();
  ctx.rede.atrasoPreparoMs = 20;
  const [a, b] = await Promise.all([
    ctx.rede.prepararEmissao(paymentIdDe("x"), "0x0000000000000000000000000000000000000001", 1),
    ctx.rede.prepararEmissao(paymentIdDe("y"), "0x0000000000000000000000000000000000000001", 1),
  ]);
  await ctx.rede.transmitir(a);
  await ctx.rede.transmitir(b);
  assert.ok(ctx.rede.sobreposicoes > 0, "sem fila, o problema do nonce aconteceria");
});

test("F2. emissões e resgates ao mesmo tempo passam pela fila única: zero sobreposição e tudo confirma", async () => {
  const ctx = await novoCtx(10);
  const { usuario, cobranca } = await usuarioComCobranca(ctx, 10_000);
  await enviarWebhook(ctx, eventoPix(cobranca.txid, 10_000));
  while (await processarProxima(ctx)) {}
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10);

  // agora: 3 Pix novos pagos (worker emitindo) + 2 resgates confirmados ao mesmo tempo
  ctx.rede.atrasoPreparoMs = 25;
  const novos = await Promise.all([1, 2, 3].map(() => usuarioComCobranca(ctx, 2_000)));
  for (const n of novos) await enviarWebhook(ctx, eventoPix(n.cobranca.txid, 2_000));
  const r1 = await previaResgate(ctx, usuario, 2);
  const outra = (await logar(ctx, "maria@example.com")).usuario; // mesma pessoa, outra sessão
  assert.equal(outra.id, usuario.id);

  const drenar = async () => {
    while (await processarProxima(ctx)) {}
  };
  const [, , resgate] = await Promise.all([drenar(), drenar(), confirmarResgate(ctx, usuario, r1.id)]);

  assert.equal(ctx.rede.sobreposicoes, 0, "nenhuma transação do servidor foi montada por cima de outra");
  assert.equal(resgate.estado, "CONFIRMADO");
  for (const n of novos) assert.equal((await estado(ctx, n.cobranca.txid)).estado, "EMISSAO_CONFIRMADA");
  assert.equal(await ctx.rede.saldo(usuario.carteira), 10 + 3 * 2 - 2);
});

test("F3. a trava é uma fila: execuções do mesmo nome nunca rodam juntas, e um erro não trava as próximas", async () => {
  const ctx = await novoCtx();
  let dentro = 0;
  let maxDentro = 0;
  const ordem: number[] = [];
  const tarefa = (i: number, falhar = false) =>
    ctx.db.comTrava("teste", async () => {
      dentro++;
      maxDentro = Math.max(maxDentro, dentro);
      await new Promise((r) => setTimeout(r, 5));
      ordem.push(i);
      dentro--;
      if (falhar) throw new Error("falhou de propósito");
      return i;
    });
  const r = await Promise.allSettled([tarefa(1), tarefa(2, true), tarefa(3), tarefa(4)]);
  assert.equal(maxDentro, 1);
  assert.deepEqual(ordem, [1, 2, 3, 4]);
  assert.equal(r[1].status, "rejected");
  assert.equal(r[3].status, "fulfilled");
});
