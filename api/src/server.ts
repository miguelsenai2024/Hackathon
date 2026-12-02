import { carregarEnv, lerConfig } from "./config.ts";
import { criarApp } from "./app.ts";
import { montarCtx } from "./montar.ts";
import { vigiarGas } from "./saude.ts";
import { iniciarWorker } from "./worker.ts";

carregarEnv();
const config = lerConfig();
const ctx = await montarCtx(config);

if (config.workerEmbutido) {
  const w = iniciarWorker(ctx);
  ctx.acordarWorker = w.acordar;
}
vigiarGas(ctx);

const app = criarApp(ctx, () => `http://127.0.0.1:${config.porta}`);
app.listen(config.porta, () => {
  console.log(`API no ar em http://localhost:${config.porta} (rede: ${ctx.rede.nome})`);
});
