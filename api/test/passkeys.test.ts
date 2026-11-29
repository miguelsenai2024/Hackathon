import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { test } from "node:test";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";
import { usuarioDaSessao } from "../src/pagamentos.ts";
import { cadastrarPasskey, entrarComPasskey, opcoesCadastroPasskey, opcoesLoginPasskey } from "../src/passkeys.ts";
import { logar, novoCtx } from "./ajuda.ts";

/**
 * "Celular de mentira": um autenticador WebAuthn em software (chave ES256, attestation "none"),
 * fazendo exatamente o que o Face ID/digital faz por baixo. Permite testar o servidor sem navegador.
 */
function novoAparelho(rpId = "localhost", origin = "http://localhost:3000") {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const credId = randomBytes(16);
  const rpIdHash = createHash("sha256").update(rpId).digest();
  let contador = 0;
  const b64 = (b: Uint8Array) => isoBase64URL.fromBuffer(new Uint8Array(b));
  const u32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const clientData = (type: string, challenge: string, o = origin) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: o, crossOrigin: false }));

  return {
    credId: b64(credId),
    criar(opcoes: { challenge: string; user: { id: string } }, o?: string) {
      const cose = new Map<number, number | Uint8Array<ArrayBufferLike>>([
        [1, 2], // kty: EC2
        [3, -7], // alg: ES256
        [-1, 1], // crv: P-256
        [-2, isoBase64URL.toBuffer(jwk.x!)],
        [-3, isoBase64URL.toBuffer(jwk.y!)],
      ]);
      const authData = Buffer.concat([
        rpIdHash,
        Buffer.from([0x45]), // UP | UV | AT
        u32(contador),
        Buffer.alloc(16), // aaguid
        Buffer.from([0, credId.length]),
        credId,
        Buffer.from(isoCBOR.encode(cose)),
      ]);
      const attObj = isoCBOR.encode(
        new Map<string, unknown>([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", new Uint8Array(authData)],
        ]) as any,
      );
      return {
        id: b64(credId),
        rawId: b64(credId),
        type: "public-key",
        response: {
          clientDataJSON: b64(clientData("webauthn.create", opcoes.challenge, o)),
          attestationObject: b64(attObj),
          transports: ["internal"],
        },
        clientExtensionResults: {},
      };
    },
    assinar(opcoes: { challenge: string }, o?: { origin?: string; outraChave?: boolean; contador?: number }) {
      contador = o?.contador ?? contador + 1;
      const authData = Buffer.concat([rpIdHash, Buffer.from([0x05]), u32(contador)]);
      const cd = clientData("webauthn.get", opcoes.challenge, o?.origin);
      const chave = o?.outraChave ? generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey : privateKey;
      const assinatura = sign("sha256", Buffer.concat([authData, createHash("sha256").update(cd).digest()]), chave);
      return {
        id: b64(credId),
        rawId: b64(credId),
        type: "public-key",
        response: { clientDataJSON: b64(cd), authenticatorData: b64(authData), signature: b64(assinatura) },
        clientExtensionResults: {},
      };
    },
  };
}

async function comPasskey() {
  const ctx = await novoCtx();
  const { usuario } = await logar(ctx, "bia@example.com");
  const aparelho = novoAparelho();
  const reg = await opcoesCadastroPasskey(ctx, usuario);
  const r = await cadastrarPasskey(ctx, usuario, reg.desafio_id, aparelho.criar(reg.opcoes));
  assert.equal(r.ok, true);
  return { ctx, usuario, aparelho };
}

test("P1. cadastra a passkey e depois entra só com ela (sem e-mail, sem código)", async () => {
  const { ctx, usuario, aparelho } = await comPasskey();
  const login = await opcoesLoginPasskey(ctx);
  const { token } = await entrarComPasskey(ctx, login.desafio_id, aparelho.assinar(login.opcoes));
  assert.equal((await usuarioDaSessao(ctx, token))?.id, usuario.id);
});

test("P2. assinatura de outra chave (passkey falsificada) é recusada", async () => {
  const { ctx, aparelho } = await comPasskey();
  const login = await opcoesLoginPasskey(ctx);
  await assert.rejects(
    entrarComPasskey(ctx, login.desafio_id, aparelho.assinar(login.opcoes, { outraChave: true })),
    (e: any) => e.codigo === "PASSKEY_INVALIDA",
  );
});

test("P3. resposta de site falso (phishing: outra origem) é recusada", async () => {
  const { ctx, aparelho } = await comPasskey();
  const login = await opcoesLoginPasskey(ctx);
  await assert.rejects(
    entrarComPasskey(ctx, login.desafio_id, aparelho.assinar(login.opcoes, { origin: "https://pix-para-cota.golpe.com" })),
    (e: any) => e.codigo === "PASSKEY_INVALIDA",
  );
});

test("P4. a mesma resposta não pode ser reaproveitada (desafio de uso único)", async () => {
  const { ctx, aparelho } = await comPasskey();
  const login = await opcoesLoginPasskey(ctx);
  const resposta = aparelho.assinar(login.opcoes);
  await entrarComPasskey(ctx, login.desafio_id, resposta);
  await assert.rejects(entrarComPasskey(ctx, login.desafio_id, resposta), (e: any) => e.codigo === "PASSKEY_INVALIDA");
});

test("P5. desafio expirado e passkey desconhecida são recusados", async () => {
  const { ctx, aparelho } = await comPasskey();
  const login = await opcoesLoginPasskey(ctx);
  const resp = aparelho.assinar(login.opcoes);
  ctx.agora = () => Date.now() + 6 * 60 * 1000;
  await assert.rejects(entrarComPasskey(ctx, login.desafio_id, resp), (e: any) => e.codigo === "PASSKEY_INVALIDA");
  ctx.agora = undefined;

  const estranho = novoAparelho();
  const l2 = await opcoesLoginPasskey(ctx);
  await assert.rejects(entrarComPasskey(ctx, l2.desafio_id, estranho.assinar(l2.opcoes)), (e: any) => e.codigo === "PASSKEY_INVALIDA");
});

test("P6. não dá para cadastrar passkey na conta dos outros usando o desafio deles", async () => {
  const ctx = await novoCtx();
  const { usuario: bia } = await logar(ctx, "bia@example.com");
  const { usuario: golpista } = await logar(ctx, "golpista@example.com");
  const reg = await opcoesCadastroPasskey(ctx, bia);
  await assert.rejects(
    cadastrarPasskey(ctx, golpista, reg.desafio_id, novoAparelho().criar(reg.opcoes)),
    (e: any) => e.codigo === "PASSKEY_INVALIDA",
  );
});

test("P7. contador que volta para trás (aparelho clonado) é recusado", async () => {
  const { ctx, aparelho } = await comPasskey();
  const l1 = await opcoesLoginPasskey(ctx);
  await entrarComPasskey(ctx, l1.desafio_id, aparelho.assinar(l1.opcoes, { contador: 10 }));
  const l2 = await opcoesLoginPasskey(ctx);
  await assert.rejects(
    entrarComPasskey(ctx, l2.desafio_id, aparelho.assinar(l2.opcoes, { contador: 3 })),
    (e: any) => e.codigo === "PASSKEY_INVALIDA",
  );
});
