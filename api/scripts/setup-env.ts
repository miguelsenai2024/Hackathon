// npm run setup → cria/completa o api/.env para desenvolvimento local.
// Só preenche o que está VAZIO. Nunca sobrescreve um valor que você já colocou.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const ENV = ".env";
const EXEMPLO = ".env.example";

const gerar: Record<string, () => string> = {
  PIX_WEBHOOK_SECRET: () => randomBytes(32).toString("hex"),
  WALLET_ENCRYPTION_KEY: () => randomBytes(32).toString("hex"),
  PGLITE_DIR: () => "./.pgdata",
};

const criado = !existsSync(ENV);
const linhas = readFileSync(criado ? EXEMPLO : ENV, "utf8").split(/\r?\n/);
const feitos: string[] = [];

const saida = linhas.map((linha) => {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(linha);
  if (!m) return linha;
  const [, nome, valor] = m;
  const vazio = valor.trim() === "" || (nome === "PGLITE_DIR" && valor.trim() === "memory://");
  if (gerar[nome] && vazio) {
    feitos.push(nome);
    return `${nome}=${gerar[nome]()}`;
  }
  return linha;
});

writeFileSync(ENV, saida.join("\n"));
console.log(criado ? "api/.env criado a partir do .env.example." : "api/.env já existia: mantive seus valores.");
console.log(feitos.length ? `Preenchido: ${feitos.join(", ")}` : "Nada para preencher.");
console.log("Valores locais de desenvolvimento. No Render, gere valores diferentes.");
