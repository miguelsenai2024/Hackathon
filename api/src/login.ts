import { createHmac, randomInt, randomUUID } from "node:crypto";
import { type Ctx, ErroNegocio, entrarComEmail } from "./pagamentos.ts";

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

/**
 * Passo 2: confere o código. Uso único, expira em 5 min, no máximo 5 tentativas.
 * O banco fica longe da API (outra região), então cada ida e volta custa caro:
 * a conferência é UM comando atômico (o UPDATE trava a linha) e conta + sessão são outro.
 */
export async function verificarCodigo(ctx: Ctx, desafioIdBruto: unknown, codigoBruto: unknown) {
  const desafioId = String(desafioIdBruto ?? "");
  const codigo = String(codigoBruto ?? "").replace(/\D/g, "");
  const invalido = () => new ErroNegocio(400, "CODIGO_INVALIDO", "Código inválido ou expirado. Peça um novo código.");
  if (!/^[0-9a-f-]{36}$/i.test(desafioId) || codigo.length !== 6) throw invalido();

  // O hash é um HMAC com a chave do servidor: quem tenta não consegue calcular hashes candidatos,
  // então comparar no banco não vaza nada útil por tempo de resposta.
  const d = (
    await ctx.db.query<{ email: string; ok: boolean; tentativas: number }>(
      `UPDATE desafios_login
          SET tentativas = tentativas + 1,
              usado_em = CASE WHEN codigo_hash = $2 THEN now() ELSE usado_em END
        WHERE id = $1 AND usado_em IS NULL AND expira_em >= $3 AND tentativas < $4
    RETURNING email, (codigo_hash = $2) AS ok, tentativas`,
      [desafioId, hashCodigo(ctx, desafioId, codigo), new Date(agora(ctx)), MAX_TENTATIVAS],
    )
  ).rows[0];

  if (!d) throw invalido();
  if (!d.ok) {
    const restantes = MAX_TENTATIVAS - d.tentativas;
    if (restantes <= 0) throw invalido();
    throw new ErroNegocio(
      400,
      "CODIGO_INCORRETO",
      `Código incorreto. ${restantes === 1 ? "Resta 1 tentativa" : `Restam ${restantes} tentativas`}.`,
    );
  }
  return entrarComEmail(ctx, d.email);
}
