import { formatEther } from "ethers";
import type { NextFunction, Request, Response } from "express";
import type { Ctx } from "./pagamentos.ts";

/** Estado da API + saldo de gás da carteira do servidor, com alerta quando está acabando. */
export async function saude(ctx: Ctx) {
  const banco = await ctx.db
    .query("SELECT 1")
    .then(() => "ok")
    .catch(() => "fora do ar");
  let gas: Record<string, unknown>;
  try {
    const { endereco, wei } = await ctx.rede.saldoGas();
    const baixo = wei < ctx.config.gasMinimoWei;
    gas = {
      carteira_do_servidor: endereco,
      saldo_eth: formatEther(wei),
      minimo_eth: formatEther(ctx.config.gasMinimoWei),
      baixo,
      alerta: baixo
        ? `Gás acabando: peça ETH de teste no faucet (rede ${ctx.rede.nome}) para ${endereco}. Sem gás, as emissões ficam atrasadas.`
        : null,
    };
  } catch (e) {
    gas = { erro: "Não consegui ler o saldo na rede", detalhe: (e as Error).message.slice(0, 200) };
  }
  return { ok: banco === "ok", banco, rede: ctx.rede.nome, gas };
}

/**
 * Guarda de gás: com o saldo crítico, a API para de aceitar NOVOS Pix e resgates,
 * para a reserva que sobrou terminar os Pix que as pessoas JÁ pagaram (esses nunca são bloqueados).
 * O saldo fica em cache por 30 s. Se a rede não responder, não bloqueia (o worker já trata atraso).
 */
export function criarGuardaGas(ctx: Ctx, cacheMs = 30_000) {
  let cache: { em: number; wei: bigint } | null = null;
  return async (_req: Request, res: Response, next: NextFunction) => {
    try {
      if (!cache || Date.now() - cache.em > cacheMs) {
        cache = { em: Date.now(), wei: (await ctx.rede.saldoGas()).wei };
      }
    } catch {
      return next();
    }
    if (cache.wei < ctx.config.gasBloqueioWei) {
      console.warn(`⚠️  Gás crítico (${formatEther(cache.wei)} ETH): recusando novos Pix/resgates até recarregar.`);
      return void res.status(503).json({
        erro: "SERVICO_PAUSADO",
        mensagem: "Estamos pausando novos investimentos por alguns minutos para manutenção. Seu dinheiro está seguro. Tente de novo em instantes.",
      });
    }
    next();
  };
}

/** Confere o gás de tempos em tempos e avisa no log (uma vez por mudança de estado). */
export function vigiarGas(ctx: Ctx, intervaloMs = 5 * 60_000) {
  let avisado = false;
  const checar = async () => {
    const s = await saude(ctx).catch(() => null);
    const g = s?.gas as { baixo?: boolean; alerta?: string } | undefined;
    if (g?.baixo && !avisado) console.warn(`⚠️  ${g.alerta}`);
    avisado = !!g?.baixo;
  };
  void checar();
  const timer = setInterval(checar, intervaloMs);
  timer.unref();
  return () => clearInterval(timer);
}
