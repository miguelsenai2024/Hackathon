import { RedeFalsa } from "../src/chain.ts";
import { lerConfig } from "../src/config.ts";
import { assinarWebhook } from "../src/cripto.ts";
import { afterEach } from "node:test";
import { type Db, abrirDb } from "../src/db.ts";
import { pedirCodigo, verificarCodigo } from "../src/login.ts";
import { type Ctx, criarCobranca, receberWebhookPix, usuarioDaSessao } from "../src/pagamentos.ts";

export const SEGREDO = "segredo-de-teste-segredo-de-teste-123";

// Cada teste cria um Postgres embutido (PGlite) em memória. Sem fechar, eles se acumulam e, com vários
// arquivos rodando em paralelo, a memória acaba e um banco novo falha ao iniciar. Fecha ao fim de cada teste.
const abertos: Db[] = [];
afterEach(async () => {
  for (const db of abertos.splice(0)) await db.fechar().catch(() => {});
});

/** Banco novo a cada teste. Com TEST_DATABASE_URL usa Postgres real (concorrência de verdade). */
export async function novoCtx(latenciaMs = 30): Promise<Ctx & { rede: RedeFalsa }> {
  const config = lerConfig({
    PIX_WEBHOOK_SECRET: SEGREDO,
    WALLET_ENCRYPTION_KEY: "ab".repeat(32),
    DEMO_SIMULADOR: "true",
    EXPLORER_TX_URL: "",
    LOGS: "off",
    WEBAUTHN_RP_ID: "localhost",
    WEBAUTHN_ORIGENS: "http://localhost:3000",
    // limites diários altos por padrão; os testes de limite (limites-diarios.test.ts) usam os reais
    LIMITE_DIARIO_INVESTIMENTO_CENTAVOS: "100000000",
    LIMITE_DIARIO_RESGATE_CENTAVOS: "100000000",
  });
  const db = await abrirDb(process.env.TEST_DATABASE_URL ?? "", "memory://");
  abertos.push(db);
  if (process.env.TEST_DATABASE_URL) {
    await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  }
  await db.migrar();
  return { db, rede: new RedeFalsa(latenciaMs), config };
}

/** Login completo: pede o código (na demo ele volta na resposta) e confere. */
export async function logar(ctx: Ctx, email: string) {
  const d = await pedirCodigo(ctx, email);
  const { token } = await verificarCodigo(ctx, d.desafio_id, d.codigo_demo);
  return { token, usuario: (await usuarioDaSessao(ctx, token))! };
}

export async function usuarioComCobranca(ctx: Ctx, valor = 10_000) {
  const { token } = await logar(ctx, "maria@example.com");
  const u = (await usuarioDaSessao(ctx, token))!;
  const c = await criarCobranca(ctx, u.id, valor);
  return { usuario: u, cobranca: c };
}

let seq = 0;
export function eventoPix(txid: string, valor: number, extra: Partial<{ id: string; pago_em: string }> = {}) {
  return { id: extra.id ?? `evt_teste_${++seq}_${Date.now()}`, txid, valor_centavos: valor, pago_em: extra.pago_em ?? new Date().toISOString() };
}

export function enviarWebhook(ctx: Ctx, evento: object, o: { segredo?: string; ts?: number } = {}) {
  const corpo = JSON.stringify(evento);
  const ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  return receberWebhookPix(ctx, corpo, { timestamp: ts, assinatura: assinarWebhook(o.segredo ?? SEGREDO, ts, corpo) });
}

export async function estado(ctx: Ctx, txid: string) {
  return (await ctx.db.query<{ estado: string; tx_hash: string | null }>("SELECT estado, tx_hash FROM cobrancas WHERE txid = $1", [txid])).rows[0];
}

export async function contar(ctx: Ctx, tabela: string, txid: string) {
  return (await ctx.db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${tabela} WHERE txid = $1`, [txid])).rows[0].n;
}
