import assert from "node:assert/strict";
import { test } from "node:test";
import { pedirCodigo, verificarCodigo } from "../src/login.ts";
import { usuarioDaSessao } from "../src/pagamentos.ts";
import { novoCtx } from "./ajuda.ts";

const erroCom = (http: number, codigo: string) => (e: any) => e.http === http && e.codigo === codigo;

test("L1. código certo entra; primeira vez cria a conta e a carteira", async () => {
  const ctx = await novoCtx();
  const d = await pedirCodigo(ctx, "  Ana@Example.com ");
  assert.match(d.codigo_demo!, /^\d{6}$/);
  const r = await verificarCodigo(ctx, d.desafio_id, d.codigo_demo);
  assert.equal(r.novo, true);
  const u = await usuarioDaSessao(ctx, r.token);
  assert.equal(u?.email, "ana@example.com");
  assert.match(u!.carteira, /^0x[0-9a-fA-F]{40}$/);

  // segunda vez: mesma conta, mesma carteira
  const d2 = await pedirCodigo(ctx, "ana@example.com");
  const r2 = await verificarCodigo(ctx, d2.desafio_id, d2.codigo_demo);
  assert.equal(r2.novo, false);
  assert.equal((await usuarioDaSessao(ctx, r2.token))?.carteira, u!.carteira);
});

test("L2. só digitar o e-mail NÃO dá acesso à conta de ninguém", async () => {
  const ctx = await novoCtx();
  const d = await pedirCodigo(ctx, "bia@example.com");
  assert.ok(!("token" in d), "pedir o código não devolve sessão");
  const errado = d.codigo_demo === "000000" ? "111111" : "000000";
  await assert.rejects(verificarCodigo(ctx, d.desafio_id, errado), erroCom(400, "CODIGO_INCORRETO"));
});

test("L3. código só vale uma vez", async () => {
  const ctx = await novoCtx();
  const d = await pedirCodigo(ctx, "bia@example.com");
  await verificarCodigo(ctx, d.desafio_id, d.codigo_demo);
  await assert.rejects(verificarCodigo(ctx, d.desafio_id, d.codigo_demo), erroCom(400, "CODIGO_INVALIDO"));
});

test("L4. depois de 5 erros, nem o código certo funciona (contra força bruta)", async () => {
  const ctx = await novoCtx();
  const d = await pedirCodigo(ctx, "bia@example.com");
  const errado = d.codigo_demo === "000000" ? "111111" : "000000";
  for (let i = 4; i >= 1; i--) {
    await assert.rejects(verificarCodigo(ctx, d.desafio_id, errado), (e: any) =>
      e.message.includes(i === 1 ? "Resta 1 tentativa" : `Restam ${i} tentativas`),
    );
  }
  await assert.rejects(verificarCodigo(ctx, d.desafio_id, errado), erroCom(400, "CODIGO_INVALIDO"));
  await assert.rejects(verificarCodigo(ctx, d.desafio_id, d.codigo_demo), erroCom(400, "CODIGO_INVALIDO"));
});

test("L5. código expira em 5 minutos", async () => {
  const ctx = await novoCtx();
  const d = await pedirCodigo(ctx, "bia@example.com");
  ctx.agora = () => Date.now() + 6 * 60 * 1000;
  await assert.rejects(verificarCodigo(ctx, d.desafio_id, d.codigo_demo), erroCom(400, "CODIGO_INVALIDO"));
});

test("L6. no máximo 5 códigos por e-mail a cada 15 minutos", async () => {
  const ctx = await novoCtx();
  for (let i = 0; i < 5; i++) await pedirCodigo(ctx, "bia@example.com");
  await assert.rejects(pedirCodigo(ctx, "bia@example.com"), erroCom(429, "MUITOS_CODIGOS"));
  await pedirCodigo(ctx, "outra@example.com"); // outro e-mail não é afetado
  ctx.agora = () => Date.now() + 16 * 60 * 1000;
  await pedirCodigo(ctx, "bia@example.com"); // depois da janela, libera
});

test("L7. código de um desafio não serve em outro; entrada malformada é recusada", async () => {
  const ctx = await novoCtx();
  const a = await pedirCodigo(ctx, "a@example.com");
  const b = await pedirCodigo(ctx, "b@example.com");
  if (a.codigo_demo !== b.codigo_demo) {
    await assert.rejects(verificarCodigo(ctx, b.desafio_id, a.codigo_demo), erroCom(400, "CODIGO_INCORRETO"));
  }
  await assert.rejects(verificarCodigo(ctx, "nao-uuid", "123456"), erroCom(400, "CODIGO_INVALIDO"));
  await assert.rejects(verificarCodigo(ctx, a.desafio_id, "12"), erroCom(400, "CODIGO_INVALIDO"));
  await assert.rejects(pedirCodigo(ctx, "isso não é e-mail"), erroCom(400, "EMAIL_INVALIDO"));
});

test("L8. sem modo demo, o código NÃO volta na resposta", async () => {
  const ctx = await novoCtx();
  ctx.config = { ...ctx.config, loginCodigoNaTela: false };
  const d = await pedirCodigo(ctx, "bia@example.com");
  assert.equal("codigo_demo" in d, false);
  assert.match(d.mensagem, /Enviamos um código/);
});
