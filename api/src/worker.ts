import { TRAVA_CARTEIRA, paymentIdDe } from "./chain.ts";
import { registrar } from "./eventos.ts";
import type { Ctx } from "./pagamentos.ts";
import { verificarPendentes } from "./verificador.ts";

const MAX_TENTATIVAS = 10;
/** Uma tarefa PROCESSANDO há mais que isso é de um worker que caiu → pode ser retomada. */
const RESERVA_EXPIRA_S = 60;
const ESPERA_CONFIRMACAO_MS = 30_000;

type Tarefa = {
  id: string;
  txid: string;
  tentativas: number;
  cotas: number;
  carteira: string;
  tx_hash: string | null;
};

class AindaPendente extends Error {}

/**
 * Pega UMA tarefa da outbox e leva até o fim. Retorna false se não havia nada.
 * FOR UPDATE SKIP LOCKED: dois workers nunca pegam a mesma tarefa.
 */
export async function processarProxima(ctx: Ctx): Promise<boolean> {
  const reservada = await ctx.db.query<{ id: string; txid: string; tentativas: number }>(
    `UPDATE outbox SET status = 'PROCESSANDO', tentativas = tentativas + 1, reservado_em = now()
     WHERE id = (
       SELECT id FROM outbox
       WHERE status = 'PENDENTE'
          OR (status = 'FALHOU' AND proxima_tentativa_em <= now())
          OR (status = 'PROCESSANDO' AND reservado_em < now() - make_interval(secs => $1))
       ORDER BY id
       LIMIT 1
       FOR UPDATE SKIP LOCKED)
     RETURNING id, txid, tentativas`,
    [RESERVA_EXPIRA_S],
  );
  const r = reservada.rows[0];
  if (!r) return false;

  const t = (
    await ctx.db.query<Tarefa>(
      `SELECT o.id, o.txid, o.tentativas, c.cotas, c.tx_hash, u.carteira
       FROM outbox o JOIN cobrancas c ON c.txid = o.txid JOIN usuarios u ON u.id = c.usuario_id
       WHERE o.id = $1`,
      [r.id],
    )
  ).rows[0];

  try {
    await emitir(ctx, t);
  } catch (e: any) {
    await registrarFalha(ctx, t, e instanceof AindaPendente ? "Aguardando confirmação da rede" : String(e?.message ?? e));
  }
  return true;
}

/**
 * Sempre começa RECONCILIANDO: antes de mandar qualquer coisa, pergunta à rede
 * o que já aconteceu. É isso que torna seguro retomar depois de uma queda.
 */
async function emitir(ctx: Ctx, t: Tarefa) {
  const { rede } = ctx;
  const paymentId = paymentIdDe(t.txid);

  // 1. Já tínhamos uma transação gravada? Vê como ela está.
  if (t.tx_hash) {
    let s = await rede.status(t.tx_hash);
    if (s === "PENDENTE") s = await rede.aguardar(t.tx_hash, ESPERA_CONFIRMACAO_MS);
    await registrar(ctx, t.txid, "RECONCILIACAO", { tx_hash: t.tx_hash, status_na_rede: s });
    if (s === "CONFIRMADA") return confirmar(ctx, t, t.tx_hash);
    if (s === "PENDENTE") throw new AindaPendente();
    // FALHOU ou DESCONHECIDA (nunca chegou à rede): segue para o passo 2
  }

  // 2. O contrato já registrou esse pagamento? (ex.: caímos depois de transmitir)
  if (await rede.jaEmitido(paymentId)) {
    const hash = (await rede.hashDaEmissao(paymentId)) ?? t.tx_hash;
    await registrar(ctx, t.txid, "RECONCILIACAO", { motivo: "contrato já tinha processado este Pix", tx_hash: hash });
    return confirmar(ctx, t, hash);
  }

  // 3. Assina, GRAVA o hash e só então transmite.
  //    Se cairmos entre gravar e transmitir, o passo 1 vê DESCONHECIDA e refaz com segurança.
  //    Na fila única da carteira do servidor: um resgate ao mesmo tempo não pega o mesmo nonce.
  const tx = await ctx.db.comTrava(TRAVA_CARTEIRA, async () => {
    const tx = await rede.prepararEmissao(paymentId, t.carteira, t.cotas);
    await ctx.db.query(
      `UPDATE cobrancas SET estado = 'EMISSAO_ENVIADA', tx_hash = $2, erro = NULL, atualizado_em = now()
       WHERE txid = $1 AND estado <> 'EMISSAO_CONFIRMADA'`,
      [t.txid, tx.hash],
    );
    t.tx_hash = tx.hash;
    await registrar(ctx, t.txid, "EMISSAO_ENVIADA", { tx_hash: tx.hash, cotas: t.cotas, tentativa: t.tentativas });
    await rede.transmitir(tx);
    return tx;
  });

  const s = await rede.aguardar(tx.hash, ESPERA_CONFIRMACAO_MS);
  if (s === "CONFIRMADA") return confirmar(ctx, t, tx.hash);
  if (s === "PENDENTE") throw new AindaPendente();
  throw new Error(`Transação ${s === "FALHOU" ? "rejeitada" : "não encontrada"} pela rede`);
}

async function confirmar(ctx: Ctx, t: Tarefa, hash: string | null) {
  await ctx.db.tx(async (q) => {
    await q.query(
      `UPDATE cobrancas SET estado = 'EMISSAO_CONFIRMADA', tx_hash = $2, erro = NULL,
              confirmado_em = COALESCE(confirmado_em, now()), atualizado_em = now()
       WHERE txid = $1`,
      [t.txid, hash],
    );
    await q.query(`UPDATE outbox SET status = 'CONFIRMADA', ultimo_erro = NULL WHERE id = $1`, [t.id]);
  });
  const c = (
    await ctx.db.query<{ duracao_ms: number }>(
      "SELECT (extract(epoch FROM confirmado_em - iniciado_em) * 1000)::int AS duracao_ms FROM cobrancas WHERE txid = $1",
      [t.txid],
    )
  ).rows[0];
  await registrar(ctx, t.txid, "EMISSAO_CONFIRMADA", { tx_hash: hash, duracao_ms: c?.duracao_ms });
}

async function registrarFalha(ctx: Ctx, t: Tarefa, erro: string) {
  const morta = t.tentativas >= MAX_TENTATIVAS;
  const esperaS = Math.min(30, 2 ** Math.max(0, t.tentativas - 1)); // 1, 2, 4, 8, 16, 30…
  await ctx.db.tx(async (q) => {
    await q.query(
      `UPDATE outbox SET status = $2, ultimo_erro = $3,
              proxima_tentativa_em = now() + make_interval(secs => $4)
       WHERE id = $1`,
      [t.id, morta ? "MORTA" : "FALHOU", erro.slice(0, 500), esperaS],
    );
    await q.query(
      `UPDATE cobrancas SET estado = $2, erro = $3, atualizado_em = now()
       WHERE txid = $1 AND estado <> 'EMISSAO_CONFIRMADA'`,
      [t.txid, morta ? "EMISSAO_FALHOU" : "EMISSAO_ATRASADA", erro.slice(0, 500)],
    );
  });
  await registrar(ctx, t.txid, morta ? "EMISSAO_DESISTIU" : "EMISSAO_ATRASADA", {
    tentativa: t.tentativas,
    proxima_em_s: morta ? null : esperaS,
    erro,
  });
}

/** Loop do worker. Retorna { parar, acordar }. */
export function iniciarWorker(ctx: Ctx, intervaloMs = 500) {
  let parado = false;
  let acordar: () => void = () => {};
  const dormir = () =>
    new Promise<void>((res) => {
      const timer = setTimeout(res, intervaloMs);
      acordar = () => {
        clearTimeout(timer);
        res();
      };
    });

  let ultimaVarredura = 0;
  (async () => {
    while (!parado) {
      try {
        if (await processarProxima(ctx)) continue;
        // sem emissões na fila: a cada 5 s, confere resgates confirmados que ainda não foram pagos
        if (Date.now() - ultimaVarredura > 5_000) {
          ultimaVarredura = Date.now();
          await verificarPendentes(ctx);
        }
        await dormir();
      } catch (e) {
        console.error("[worker] erro inesperado:", e);
        await dormir();
      }
    }
  })();

  return {
    parar: () => {
      parado = true;
      acordar();
    },
    acordar: () => acordar(),
  };
}
