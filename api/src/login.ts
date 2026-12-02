import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { type Ctx, ErroNegocio, abrirSessao, usuarioPorEmail } from "./pagamentos.ts";

const VALIDADE_CODIGO_S = 300;
const MAX_TENTATIVAS = 5;
/** No máximo N códigos por e-mail a cada 15 minutos (freia força bruta e spam). */
const MAX_CODIGOS_POR_JANELA = 5;

const agora = (ctx: Ctx) => (ctx.agora ? ctx.agora() : Date.now());

export function normalizarEmail(bruto: unknown) {
  const email = String(bruto ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new ErroNegocio(400, "EMAIL_INVALIDO", "Digite um e-mail válido.");
  }
  return email;
}

/** HMAC com a chave do servidor: mesmo vendo o banco, ninguém testa os 1 milhão de códigos offline. */
const hashCodigo = (ctx: Ctx, desafioId: string, codigo: string) =>
  createHmac("sha256", Buffer.from(ctx.config.walletKeyHex, "hex")).update(`login:${desafioId}:${codigo}`).digest("hex");

/**
 * Passo 1: a pessoa digita o e-mail e recebe um código de 6 dígitos.
 * Não existe envio de e-mail de verdade nesta demo: com LOGIN_CODIGO_NA_TELA o código volta na resposta.
 * A resposta é a mesma exista ou não a conta (não revela quem é cliente).
 */
export async function pedirCodigo(ctx: Ctx, emailBruto: unknown) {
  const email = normalizarEmail(emailBruto);
  const recentes = (
    await ctx.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM desafios_login WHERE email = $1 AND criado_em > $2",
      [email, new Date(agora(ctx) - 15 * 60 * 1000)],
    )
  ).rows[0].n;
  if (recentes >= MAX_CODIGOS_POR_JANELA) {
    throw new ErroNegocio(429, "MUITOS_CODIGOS", "Você pediu muitos códigos. Espere alguns minutos e tente de novo.");
  }

  const id = randomUUID();
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiraEm = new Date(agora(ctx) + VALIDADE_CODIGO_S * 1000);
  await ctx.db.query(
    "INSERT INTO desafios_login (id, email, codigo_hash, expira_em, criado_em) VALUES ($1, $2, $3, $4, $5)",
    [id, email, hashCodigo(ctx, id, codigo), expiraEm, new Date(agora(ctx))],
  );
  return {
    desafio_id: id,
    expira_em: expiraEm,
    mensagem: ctx.config.loginCodigoNaTela
      ? "Demonstração: em vez de mandar por e-mail, mostramos o código aqui."
      : `Enviamos um código de 6 dígitos para ${email}.`,
    ...(ctx.config.loginCodigoNaTela ? { codigo_demo: codigo } : {}),
  };
}

/** Passo 2: confere o código. Uso único, expira em 5 min, no máximo 5 tentativas. */
export async function verificarCodigo(ctx: Ctx, desafioIdBruto: unknown, codigoBruto: unknown) {
  const desafioId = String(desafioIdBruto ?? "");
  const codigo = String(codigoBruto ?? "").replace(/\D/g, "");
  const invalido = () => new ErroNegocio(400, "CODIGO_INVALIDO", "Código inválido ou expirado. Peça um novo código.");
  if (!/^[0-9a-f-]{36}$/i.test(desafioId) || codigo.length !== 6) throw invalido();

  const resultado = await ctx.db.tx(async (t) => {
    const d = (
      await t.query<{ email: string; codigo_hash: string; expira_em: Date; tentativas: number; usado_em: Date | null }>(
        "SELECT email, codigo_hash, expira_em, tentativas, usado_em FROM desafios_login WHERE id = $1 FOR UPDATE",
        [desafioId],
      )
    ).rows[0];
    if (!d || d.usado_em || new Date(d.expira_em).getTime() < agora(ctx) || d.tentativas >= MAX_TENTATIVAS) {
      return { ok: false as const, restantes: 0 };
    }
    const certo = Buffer.from(hashCodigo(ctx, desafioId, codigo), "hex");
    const ok = timingSafeEqual(certo, Buffer.from(d.codigo_hash, "hex"));
    await t.query(
      `UPDATE desafios_login SET tentativas = tentativas + 1, usado_em = CASE WHEN $2 THEN now() ELSE usado_em END
       WHERE id = $1`,
      [desafioId, ok],
    );
    return ok ? { ok: true as const, email: d.email } : { ok: false as const, restantes: MAX_TENTATIVAS - d.tentativas - 1 };
  });

  if (!resultado.ok) {
    if (resultado.restantes > 0) {
      throw new ErroNegocio(
        400,
        "CODIGO_INCORRETO",
        `Código incorreto. ${resultado.restantes === 1 ? "Resta 1 tentativa" : `Restam ${resultado.restantes} tentativas`}.`,
      );
    }
    throw invalido();
  }
  const u = await usuarioPorEmail(ctx, resultado.email);
  return { token: await abrirSessao(ctx, u.id), novo: u.novo };
}
