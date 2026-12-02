require("@nomicfoundation/hardhat-toolbox");

// Segredos vêm de contracts/.env (fora do Git). Veja .env.example.
try {
  process.loadEnvFile(".env");
} catch {}

const { BASE_SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY } = process.env;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun" },
  },
  networks: {
    localhost: { url: "http://127.0.0.1:8545" },
    ...(BASE_SEPOLIA_RPC_URL && DEPLOYER_PRIVATE_KEY
      ? { baseSepolia: { url: BASE_SEPOLIA_RPC_URL, accounts: [DEPLOYER_PRIVATE_KEY], chainId: 84532 } }
      : {}),
  },
};
