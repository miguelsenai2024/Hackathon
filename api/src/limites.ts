import type { NextFunction, Request, Response } from "express";
import type { Config } from "./config.ts";

/**
 * Limite de pedidos por janela fixa, em memória.
 * Suficiente para a demo (um processo só). Com várias instâncias, trocar por Redis/Upstash.
 */
export class Limitador {
  private baldes = new Map<string, { inicio: number; n: number }>();
  agora: () => number = Date.now;

  /** Conta um pedido para `chave`. Devolve se pode seguir e em quantos segundos libera. */
  tentar(chave: string, max: number, janelaMs: number) {
    const t = this.agora();
    if (this.baldes.size > 50_000) this.limpar(t);
    let b = this.baldes.get(chave);
    if (!b || t - b.inicio >= janelaMs) {
      b = { inicio: t, n: 0 };
      this.baldes.set(chave, b);
    }
    b.n++;
    return { ok: b.n <= max, restam: Math.max(0, max - b.n), liberaEmS: Math.ceil((b.inicio + janelaMs - t) / 1000) };
  }

  private limpar(t: number) {
    // janela mais longa usada é 1 h
    for (const [k, b] of this.baldes) if (t - b.inicio > 3_600_000) this.baldes.delete(k);
  }
}

type Regra = { max: number; janelaMs: number };
export type Regras = { porIp?: Regra; porUsuario?: Regra };

const MIN = 60_000;
const HORA = 60 * MIN;

/**
 * Limites da demo pública. Pensados para uma pessoa de verdade nunca esbarrar,
 * mas um script em loop parar logo (e não gastar o ETH de gás do servidor).
 */
export const LIMITES = {
  geral: { porIp: { max: 300, janelaMs: MIN } },
  pedirCodigo: { porIp: { max: 10, janelaMs: 15 * MIN } },
  verificarLogin: { porIp: { max: 30, janelaMs: 15 * MIN } },
  // cada Pix pago vira uma transação paga pelo servidor
  criarCobranca: { porIp: { max: 20, janelaMs: HORA }, porUsuario: { max: 10, janelaMs: HORA } },
  simuladorPix: { porIp: { max: 40, janelaMs: HORA }, porUsuario: { max: 20, janelaMs: HORA } },
  resgate: { porIp: { max: 20, janelaMs: HORA }, porUsuario: { max: 10, janelaMs: HORA } },
} satisfies Record<string, Regras>;

/** Middleware: aplica as regras por IP e (se já autenticado) por usuário. */
export function limitar(limitador: Limitador, config: Config, nome: string, regras: Regras) {
  return (req: Request & { usuario?: { id: string } }, res: Response, next: NextFunction) => {
    if (!config.limitesAtivos) return next();
    const checagens: [string, Regra][] = [];
    if (regras.porIp) checagens.push([`${nome}:ip:${req.ip}`, regras.porIp]);
    if (regras.porUsuario && req.usuario) checagens.push([`${nome}:u:${req.usuario.id}`, regras.porUsuario]);
    for (const [chave, r] of checagens) {
      const v = limitador.tentar(chave, r.max, r.janelaMs);
      if (!v.ok) {
        const minutos = Math.max(1, Math.ceil(v.liberaEmS / 60));
        res.setHeader("Retry-After", String(v.liberaEmS));
        return void res.status(429).json({
          erro: "MUITOS_PEDIDOS",
          mensagem: `Muitas tentativas em pouco tempo. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`,
          tentar_de_novo_em_s: v.liberaEmS,
        });
      }
    }
    next();
  };
}
