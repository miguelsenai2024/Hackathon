// npm run gerar-carteira → cria a carteira do SERVIDOR (quem publica o contrato e emite as cotas)
// e grava a chave em contracts/.env, sem mostrar a chave na tela. Só mostra o endereço público.
// Não sobrescreve uma chave que já exista.
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const { Wallet } = require("ethers");

const ENV = ".env";
let texto = existsSync(ENV) ? readFileSync(ENV, "utf8") : readFileSync(".env.example", "utf8");

const atual = /^DEPLOYER_PRIVATE_KEY=(.*)$/m.exec(texto)?.[1]?.trim();
if (atual) {
  console.log("contracts/.env já tem DEPLOYER_PRIVATE_KEY. Nada foi alterado.");
  console.log(`Endereço dessa carteira: ${new Wallet(atual).address}`);
  process.exit(0);
}

const w = Wallet.createRandom();
texto = /^DEPLOYER_PRIVATE_KEY=.*$/m.test(texto)
  ? texto.replace(/^DEPLOYER_PRIVATE_KEY=.*$/m, `DEPLOYER_PRIVATE_KEY=${w.privateKey}`)
  : texto + `\nDEPLOYER_PRIVATE_KEY=${w.privateKey}\n`;
writeFileSync(ENV, texto);

console.log("Carteira do servidor criada e chave gravada em contracts/.env (fora do Git).");
console.log(`\nEndereço público (pode compartilhar, é para o faucet):\n  ${w.address}\n`);
console.log("Guarde uma cópia do contracts/.env num gerenciador de senhas. Se perder, é só gerar outra e publicar de novo.");
