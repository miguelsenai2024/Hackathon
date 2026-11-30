import { randomUUID } from "node:crypto";
import {
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL, isoUint8Array } from "@simplewebauthn/server/helpers";
import { type Ctx, ErroNegocio, abrirSessao } from "./pagamentos.ts";

/**
 * Login com passkey (Face ID / digital / PIN do aparelho), via WebAuthn.
 * Fluxo: a pessoa entra a primeira vez com o código de 6 dígitos e cadastra a passkey;
 * das próximas vezes entra só com o rosto/digital, sem e-mail e sem senha.
 * A chave privada da passkey nunca sai do aparelho: o servidor guarda só a chave pública.
 */

const VALIDADE_DESAFIO_S = 300;
const agora = (ctx: Ctx) => (ctx.agora ? ctx.agora() : Date.now());
type Usuario = { id: string; email: string };

const falhou = () =>
  new ErroNegocio(400, "PASSKEY_INVALIDA", "Não conseguimos confirmar sua identidade. Tente de novo ou entre com o código.");

async function guardarDesafio(ctx: Ctx, tipo: "REGISTRO" | "LOGIN", desafio: string, usuarioId: string | null) {
  const id = randomUUID();
  await ctx.db.query(
    "INSERT INTO desafios_passkey (id, tipo, usuario_id, desafio, expira_em) VALUES ($1, $2, $3, $4, $5)",
    [id, tipo, usuarioId, desafio, new Date(agora(ctx) + VALIDADE_DESAFIO_S * 1000)],
  );
  return id;
}

/** Consome o desafio (uso único). Devolve null se não existe, expirou, já foi usado ou é de outro tipo/usuário. */
async function consumirDesafio(ctx: Ctx, idBruto: unknown, tipo: "REGISTRO" | "LOGIN", usuarioId: string | null) {
  const id = String(idBruto ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = await ctx.db.query<{ desafio: string }>(
    `UPDATE desafios_passkey SET usado_em = now()
     WHERE id = $1 AND tipo = $2 AND usado_em IS NULL AND expira_em > $3
       AND usuario_id IS NOT DISTINCT FROM $4
     RETURNING desafio`,
    [id, tipo, new Date(agora(ctx)), usuarioId],
  );
  return r.rows[0]?.desafio ?? null;
}

// ------------------------------------------------------------------ cadastro (pessoa já logada)

export async function opcoesCadastroPasskey(ctx: Ctx, u: Usuario) {
  const existentes = await ctx.db.query<{ id: string; transportes: string | null }>(
    "SELECT id, transportes FROM passkeys WHERE usuario_id = $1",
    [u.id],
  );
  const opcoes = await generateRegistrationOptions({
    rpName: "Pix para Cota",
    rpID: ctx.config.webauthnRpId,
    userName: u.email,
    userID: isoUint8Array.fromUTF8String(u.id),
    attestationType: "none",
    // não deixa cadastrar duas vezes a mesma passkey
    excludeCredentials: existentes.rows.map((p) => ({
      id: p.id,
      transports: (p.transportes?.split(",") ?? []) as AuthenticatorTransportFuture[],
    })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  return { desafio_id: await guardarDesafio(ctx, "REGISTRO", opcoes.challenge, u.id), opcoes };
}

export async function cadastrarPasskey(ctx: Ctx, u: Usuario, desafioId: unknown, resposta: unknown) {
  const desafio = await consumirDesafio(ctx, desafioId, "REGISTRO", u.id);
  if (!desafio) throw falhou();
  let v;
  try {
    v = await verifyRegistrationResponse({
      response: resposta as RegistrationResponseJSON,
      expectedChallenge: desafio,
      expectedOrigin: ctx.config.webauthnOrigens,
      expectedRPID: ctx.config.webauthnRpId,
      requireUserVerification: false,
    });
  } catch {
    throw falhou();
  }
  if (!v.verified || !v.registrationInfo) throw falhou();
  const { credential } = v.registrationInfo;
  await ctx.db.query(
    `INSERT INTO passkeys (id, usuario_id, chave_publica, contador, transportes) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [
      credential.id,
      u.id,
      isoBase64URL.fromBuffer(credential.publicKey),
      credential.counter,
      credential.transports?.join(",") ?? null,
    ],
  );
  return { ok: true, mensagem: "Pronto! Da próxima vez você entra só com a biometria do aparelho." };
}

// ------------------------------------------------------------------ login (sem e-mail)

export async function opcoesLoginPasskey(ctx: Ctx) {
  // sem allowCredentials: o aparelho oferece as passkeys que tem para este site
  const opcoes = await generateAuthenticationOptions({ rpID: ctx.config.webauthnRpId, userVerification: "preferred" });
  return { desafio_id: await guardarDesafio(ctx, "LOGIN", opcoes.challenge, null), opcoes };
}

export async function entrarComPasskey(ctx: Ctx, desafioId: unknown, resposta: unknown) {
  const desafio = await consumirDesafio(ctx, desafioId, "LOGIN", null);
  const r = resposta as AuthenticationResponseJSON;
  if (!desafio || typeof r?.id !== "string") throw falhou();

  const p = (
    await ctx.db.query<{ id: string; usuario_id: string; chave_publica: string; contador: string; transportes: string | null }>(
      "SELECT * FROM passkeys WHERE id = $1",
      [r.id],
    )
  ).rows[0];
  if (!p) throw falhou();

  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: r,
      expectedChallenge: desafio,
      expectedOrigin: ctx.config.webauthnOrigens,
      expectedRPID: ctx.config.webauthnRpId,
      requireUserVerification: false,
      credential: {
        id: p.id,
        publicKey: isoBase64URL.toBuffer(p.chave_publica),
        counter: Number(p.contador),
        transports: (p.transportes?.split(",") ?? []) as AuthenticatorTransportFuture[],
      },
    });
  } catch {
    throw falhou();
  }
  if (!v.verified) throw falhou();
  // contador: se um aparelho clonado tentar reusar a passkey, o contador não bate
  await ctx.db.query("UPDATE passkeys SET contador = $2, usado_em = now() WHERE id = $1", [
    p.id,
    v.authenticationInfo.newCounter,
  ]);
  return { token: await abrirSessao(ctx, p.usuario_id), novo: false };
}
