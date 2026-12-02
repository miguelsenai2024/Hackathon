import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Wallet } from "ethers";

// ---------- Assinatura do webhook Pix (HMAC-SHA256) ----------
// Cabeçalhos: X-Pix-Timestamp (segundos Unix) e X-Pix-Assinatura (hex).
// A assinatura cobre "timestamp.corpo", então trocar o horário invalida a assinatura.

export function assinarWebhook(secret: string, timestamp: string, corpo: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${corpo}`).digest("hex");
}

export type Verificacao = { ok: true } | { ok: false; motivo: string };

export function verificarWebhook(
  secret: string,
  timestamp: string | undefined,
  corpo: string,
  assinatura: string | undefined,
  agoraMs: number,
  toleranciaS: number,
): Verificacao {
  if (!timestamp || !assinatura) return { ok: false, motivo: "CABECALHOS_AUSENTES" };
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, motivo: "TIMESTAMP_INVALIDO" };
  const esperada = Buffer.from(assinarWebhook(secret, timestamp, corpo), "hex");
  const recebida = Buffer.from(assinatura, "hex");
  // comparação em tempo constante: não vaza quantos caracteres batem
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) {
    return { ok: false, motivo: "ASSINATURA_INVALIDA" };
  }
  const idadeS = Math.abs(agoraMs / 1000 - Number(timestamp));
  if (idadeS > toleranciaS) return { ok: false, motivo: "REPLAY_OU_RELOGIO" };
  return { ok: true };
}

// ---------- Carteira do usuário (custódia no servidor, Fatia 1) ----------

export function novaCarteira(chaveHex: string): { endereco: string; chaveCifrada: string } {
  // chave aleatória direto (32 bytes do CSPRNG): createRandom() derivaria um mnemônico, que é lento e não usamos
  const w = new Wallet("0x" + randomBytes(32).toString("hex"));
  return { endereco: w.address, chaveCifrada: cifrar(w.privateKey, chaveHex) };
}

export function abrirCarteira(chaveCifrada: string, chaveHex: string): Wallet {
  return new Wallet(decifrar(chaveCifrada, chaveHex));
}

function cifrar(texto: string, chaveHex: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(chaveHex, "hex"), iv);
  const ct = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}

function decifrar(b64: string, chaveHex: string): string {
  const buf = Buffer.from(b64, "base64");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(chaveHex, "hex"), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
}

// ---------- Utilidades ----------

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const ALFANUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
/** txid no formato do Pix (BCB): 26 a 35 caracteres alfanuméricos. Usamos 32. */
export function novoTxid(): string {
  const bytes = randomBytes(32);
  let s = "";
  for (const b of bytes) s += ALFANUM[b % ALFANUM.length];
  return s;
}
