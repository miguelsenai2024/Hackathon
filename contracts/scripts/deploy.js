// Publica o CotaFundo e imprime as linhas para colar no api/.env.
//   Local:        npm run node   (em outro terminal)  →  npm run deploy:local
//   Base Sepolia: preencha contracts/.env            →  npm run deploy:base-sepolia
const { ethers, network } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  const minter = process.env.MINTER_ADDRESS || deployer.address;
  const saldo = await ethers.provider.getBalance(deployer.address);

  console.log(`Rede:     ${network.name} (chainId ${(await ethers.provider.getNetwork()).chainId})`);
  console.log(`Deployer: ${deployer.address} (saldo ${ethers.formatEther(saldo)} ETH)`);
  console.log(`Minter:   ${minter}`);
  if (saldo === 0n) throw new Error("Deployer sem ETH. Pegue ETH de teste no faucet antes.");

  const Cota = await ethers.getContractFactory("CotaFundo");
  const cota = await Cota.deploy(deployer.address, minter);
  const recibo = await cota.deploymentTransaction().wait();
  const endereco = await cota.getAddress();

  console.log(`\nCotaFundo publicado em ${endereco} (bloco ${recibo.blockNumber})`);
  console.log("\n# Cole no api/.env:");
  console.log(`CONTRACT_ADDRESS=${endereco}`);
  console.log(`CONTRACT_DEPLOY_BLOCK=${recibo.blockNumber}`);
  if (network.name === "baseSepolia") {
    console.log(`\nVer no explorador: https://sepolia.basescan.org/address/${endereco}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
