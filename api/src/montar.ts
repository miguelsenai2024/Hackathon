import { RedeEthers, RedeFalsa, type Rede } from "./chain.ts";
import type { Config } from "./config.ts";
import { abrirDb } from "./db.ts";
import type { Ctx } from "./pagamentos.ts";

/** Monta banco + rede a partir da configuração. Usado pela API e pelo worker separado. */
export async function montarCtx(config: Config): Promise<Ctx> {
  const db = await abrirDb(config.databaseUrl, config.pgliteDir);
  await db.migrar();

  let rede: Rede;
  if (config.rpcUrl) {
    if (!config.contractAddress || !config.minterPrivateKey) {
      throw new Error("Com RPC_URL definido, CONTRACT_ADDRESS e MINTER_PRIVATE_KEY são obrigatórios");
    }
    rede = new RedeEthers({
      nome: config.rede,
      rpcUrl: config.rpcUrl,
      minterPrivateKey: config.minterPrivateKey,
      contractAddress: config.contractAddress,
      blocoDeploy: config.contractDeployBlock,
    });
  } else {
    console.warn("[aviso] RPC_URL vazio: usando REDE FALSA em memória. Não use isso na demo final.");
    rede = new RedeFalsa(1500);
  }
  // Rede falsa ou blockchain local: o hash não existe no explorador público, então não há link.
  if (rede instanceof RedeFalsa || /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(config.rpcUrl)) {
    config = { ...config, explorerTxUrl: "" };
  }
  return { db, rede, config };
}
