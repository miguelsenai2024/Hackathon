export type Config = {
  porta: number;
  corsOrigem: string;
  databaseUrl: string;
  pgliteDir: string;
  webhookSecret: string;
  walletKeyHex: string;
  rede: string;
  rpcUrl: string;
  contractAddress: string;
  contractDeployBlock: number;
  minterPrivateKey: string;
  explorerTxUrl: string;
  demoSimulador: boolean;
  workerEmbutido: boolean;
  /** 1 cota = R$ 10,00 */
  valorCotaCentavos: number;
  /** Validade do Pix em segundos */
  validadeCobrancaS: number;
  /** Tolerância do carimbo de tempo do webhook (anti-replay) */
  toleranciaWebhookS: number;
  /** Demo: devolve o código de login na resposta (não há envio de e-mail de verdade) */
  loginCodigoNaTela: boolean;
  /** WebAuthn: domínio do site (sem porta) e origens aceitas */
  webauthnRpId: string;
  webauthnOrigens: string[];
  /** Abaixo disso, /saude e os logs avisam que o gás está acabando */
  gasMinimoWei: bigint;
  /** false = não escreve logs no console (os eventos continuam indo para o banco) */
  logsNoConsole: boolean;
  /** Abaixo disso, a API para de aceitar NOVOS Pix e resgates (os já pagos continuam sendo emitidos) */
  gasBloqueioWei: bigint;
  /** Express "trust proxy": no Render/Vercel use 1, para o IP do cliente vir do X-Forwarded-For */
  trustProxy: boolean | number;
  /** false desliga os limites de pedidos (só para testes de carga) */
  limitesAtivos: boolean;
  /** Limite diário de movimentação por pessoa (dia de São Paulo) */
  limiteDiarioInvestimentoCentavos: number;
  limiteDiarioResgateCentavos: number;
};

export function carregarEnv(): void {
  try {
    process.loadEnvFile(".env");
  } catch {
    // sem .env: usa só as variáveis do ambiente (ex.: Render)
  }
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const obrigatorio = (nome: string): string => {
    const v = env[nome];
    if (!v) throw new Error(`Variável de ambiente obrigatória ausente: ${nome} (veja api/.env.example)`);
    return v;
  };
  const walletKeyHex = obrigatorio("WALLET_ENCRYPTION_KEY");
  if (!/^[0-9a-fA-F]{64}$/.test(walletKeyHex)) {
    throw new Error("WALLET_ENCRYPTION_KEY precisa ter 64 caracteres hexadecimais (32 bytes)");
  }
  const webhookSecret = obrigatorio("PIX_WEBHOOK_SECRET");
  if (webhookSecret.length < 32) throw new Error("PIX_WEBHOOK_SECRET precisa ter pelo menos 32 caracteres");

  return {
    porta: Number(env.PORT ?? 3001),
    corsOrigem: env.CORS_ORIGIN ?? "*",
    databaseUrl: env.DATABASE_URL ?? "",
    pgliteDir: env.PGLITE_DIR ?? "./.pgdata",
    webhookSecret,
    walletKeyHex,
    rede: env.REDE ?? "base-sepolia",
    rpcUrl: env.RPC_URL ?? "",
    contractAddress: env.CONTRACT_ADDRESS ?? "",
    contractDeployBlock: Number(env.CONTRACT_DEPLOY_BLOCK ?? 0),
    minterPrivateKey: env.MINTER_PRIVATE_KEY ?? "",
    explorerTxUrl: env.EXPLORER_TX_URL ?? "https://sepolia.basescan.org/tx/",
    demoSimulador: env.DEMO_SIMULADOR === "true",
    workerEmbutido: env.WORKER_EMBUTIDO !== "false",
    valorCotaCentavos: 1000,
    validadeCobrancaS: Number(env.VALIDADE_COBRANCA_S ?? 600),
    toleranciaWebhookS: 300,
    // || (e não ??): variável presente mas vazia no .env também cai no padrão
    loginCodigoNaTela: (env.LOGIN_CODIGO_NA_TELA || env.DEMO_SIMULADOR) === "true",
    webauthnRpId: env.WEBAUTHN_RP_ID || "localhost",
    webauthnOrigens: (env.WEBAUTHN_ORIGENS || env.CORS_ORIGIN || "http://localhost:3000")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s !== "*"),
    // ~20 emissões na Base Sepolia com o gás de hoje
    gasMinimoWei: BigInt(env.GAS_MINIMO_WEI ?? "20000000000000"),
    logsNoConsole: env.LOGS !== "off",
    // ~8 emissões de reserva: o suficiente para terminar os Pix que já foram pagos
    gasBloqueioWei: BigInt(env.GAS_BLOQUEIO_WEI || "5000000000000"),
    trustProxy: /^\d+$/.test(env.TRUST_PROXY ?? "") ? Number(env.TRUST_PROXY) : env.TRUST_PROXY === "true",
    limitesAtivos: env.LIMITES !== "off",
    limiteDiarioInvestimentoCentavos: Number(env.LIMITE_DIARIO_INVESTIMENTO_CENTAVOS || 1_000_000), // R$ 10.000
    limiteDiarioResgateCentavos: Number(env.LIMITE_DIARIO_RESGATE_CENTAVOS || 500_000), // R$ 5.000
  };
}
