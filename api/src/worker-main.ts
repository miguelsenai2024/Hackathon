// Worker de emissão como processo separado (ex.: "Background Worker" no Render).
// Na API, use WORKER_EMBUTIDO=false para não rodar dois loops.
import { carregarEnv, lerConfig } from "./config.ts";
import { montarCtx } from "./montar.ts";
import { iniciarWorker } from "./worker.ts";

carregarEnv();
const ctx = await montarCtx(lerConfig());
const w = iniciarWorker(ctx);
console.log(`Worker de emissão rodando (rede: ${ctx.rede.nome})`);

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sinal, async () => {
    w.parar();
    await ctx.db.fechar();
    process.exit(0);
  });
}
