#!/usr/bin/env node
// Barra o commit se algum arquivo no stage parecer conter chave privada ou segredo.
// Roda sozinho no pre-commit (.githooks/pre-commit). Para varrer o repositório todo:
//   node scripts/verificar-segredos.mjs --tudo
// Linha que é de propósito (ex.: valor público de teste): termine com  // segredo-publico-de-teste
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const tudo = process.argv.includes("--tudo");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const arquivos = (tudo ? git("ls-files") : git("diff", "--cached", "--name-only", "--diff-filter=ACMR"))
  .split("\n")
  .filter(Boolean);

const PROIBIDOS = [/(^|\/)\.env$/, /(^|\/)\.env\.(?!example$)[^/]+$/, /\.pem$/, /\.key$/, /id_rsa/];
const ULTRA_SENSIVEIS = [
  { nome: "chave privada (0x + 64 hex)", re: /\b0x[0-9a-fA-F]{64}\b/ },
  { nome: "frase de recuperação (12/24 palavras)", re: /\b(mnemonic|seed ?phrase)\b\s*[:=]\s*["']?\w+( \w+){11,}/i },
  {
    nome: "segredo atribuído",
    // o valor não pode conter $ { } ( ) [ ] * \ | ` : assim código (`${x}`, regex) não conta como segredo
    re: /[A-Z0-9_]*(PRIVATE_KEY|SECRET|ENCRYPTION_KEY|API_KEY|PASSWORD|DATABASE_URL)\s*[:=]\s*["']?[^\s"'#`${}()[\]*\\|]{12,}/,
  },
  { nome: "URL com senha", re: /postgres(ql)?:\/\/[^:\s]+:[^@\s]{6,}@/ },
  { nome: "URL de RPC com chave (Alchemy/Infura)", re: /(alchemy\.com\/v2|infura\.io\/v3)\/(?!\.\.\.)[A-Za-z0-9_-]{10,}/ },
  { nome: "bloco de chave PEM", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];
const IGNORAR_ARQUIVO = [/package-lock\.json$/, /\.example$/, /verificar-segredos\.mjs$/, /\.(png|jpe?g|gif|pdf|ico)$/i];
// hashes de transação/bytes32 em testes têm o mesmo formato de chave; só olhamos 0x+64 fora de testes
const EH_TESTE = /(^|\/)test\//;

const achados = [];
for (const arq of arquivos) {
  if (PROIBIDOS.some((re) => re.test(arq))) {
    achados.push(`${arq}: arquivo que nunca deve ir para o Git`);
    continue;
  }
  if (IGNORAR_ARQUIVO.some((re) => re.test(arq))) continue;
  let texto;
  try {
    texto = tudo ? readFileSync(arq, "utf8") : git("show", `:${arq}`);
  } catch {
    continue;
  }
  texto.split(/\r?\n/).forEach((linha, i) => {
    if (linha.includes("segredo-publico-de-teste")) return;
    for (const { nome, re } of ULTRA_SENSIVEIS) {
      if (nome.startsWith("chave privada") && EH_TESTE.test(arq)) continue;
      // exemplos de documentação: "postgres://...", "<sua-chave>", "SEU_TOKEN"
      if (nome === "segredo atribuído" && /\.\.\.|<[^>]+>|\bSE[UA]_/.test(linha)) continue;
      if (re.test(linha)) achados.push(`${arq}:${i + 1}: possível ${nome}`);
    }
  });
}

if (achados.length) {
  console.error("\n🚫 Commit bloqueado: possível segredo encontrado\n");
  for (const a of achados) console.error("  " + a);
  console.error("\nTire o segredo do arquivo (use o .env). Se for falso positivo, marque a linha com");
  console.error("// segredo-publico-de-teste  ou rode o commit com --no-verify por sua conta.\n");
  process.exit(1);
}
console.log(`✔ Nenhum segredo encontrado (${arquivos.length} arquivo(s) verificados).`);
