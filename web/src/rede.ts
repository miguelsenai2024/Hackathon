import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Leitura DIRETA da rede, do navegador, sem passar pela nossa API.
 * É isso que torna o recibo verificável: o endereço do contrato e o nó público vêm da configuração do site,
 * não da resposta do servidor. Se o servidor mentisse, a conferência mostraria a diferença.
 */
export const REDE = {
  nome: "Base Sepolia",
  rpc: (import.meta.env.VITE_RPC_URL as string | undefined) || "https://sepolia.base.org",
  contrato: ((import.meta.env.VITE_CONTRACT_ADDRESS as string | undefined) || "0x2612A16333Ba6d382196999E753e344bDafc8218").toLowerCase(),
  explorador: (import.meta.env.VITE_EXPLORER_URL as string | undefined) || "https://sepolia.basescan.org",
};

const keccak = (s: string) => "0x" + bytesToHex(keccak_256(utf8ToBytes(s)));

/** O mesmo cálculo do contrato e da API: paymentId = keccak256("pix:" + txid). */
export const paymentIdDe = (txid: string) => keccak(`pix:${txid}`);

const TOPICO_COTA_EMITIDA = keccak("CotaEmitida(bytes32,address,uint256)");
const SELETOR_TOTAL = "0x18160ddd"; // totalSupply()
const SELETOR_PROCESSADO = keccak("pagamentoProcessado(bytes32)").slice(0, 10);

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(REDE.rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message ?? "Erro no nó da rede");
  return j.result as T;
}

type Log = { address: string; topics: string[]; data: string };
type ReciboTx = { status: string; blockNumber: string; to: string | null; logs: Log[] } | null;

export type Conferencia = {
  paymentId: string;
  /** a transação existe, deu certo e foi para o contrato oficial */
  transacaoOk: boolean;
  /** dentro dela há o evento CotaEmitida com ESTE paymentId */
  eventoEncontrado: boolean;
  /** o contrato diz que este pagamento já foi processado (não pode emitir de novo) */
  marcadoNoContrato: boolean;
  cotas: number | null;
  para: string | null;
  bloco: number | null;
  quando: Date | null;
};

/** Confere um recibo: txid do Pix + hash da transação. */
export async function conferirRecibo(txid: string, txHash: string): Promise<Conferencia> {
  const paymentId = paymentIdDe(txid);
  const [rec, processado] = await Promise.all([
    rpc<ReciboTx>("eth_getTransactionReceipt", [txHash]),
    rpc<string>("eth_call", [{ to: REDE.contrato, data: SELETOR_PROCESSADO + paymentId.slice(2) }, "latest"]),
  ]);

  const transacaoOk = !!rec && rec.status === "0x1" && rec.to?.toLowerCase() === REDE.contrato;
  const ev = rec?.logs.find(
    (l) =>
      l.address.toLowerCase() === REDE.contrato &&
      l.topics[0] === TOPICO_COTA_EMITIDA &&
      l.topics[1]?.toLowerCase() === paymentId,
  );
  let quando: Date | null = null;
  if (rec) {
    const bloco = await rpc<{ timestamp: string }>("eth_getBlockByNumber", [rec.blockNumber, false]);
    quando = new Date(parseInt(bloco.timestamp, 16) * 1000);
  }
  return {
    paymentId,
    transacaoOk,
    eventoEncontrado: !!ev,
    marcadoNoContrato: BigInt(processado || "0x0") === 1n,
    cotas: ev ? Number(BigInt(ev.data)) : null,
    para: ev ? "0x" + ev.topics[2].slice(26) : null,
    bloco: rec ? parseInt(rec.blockNumber, 16) : null,
    quando,
  };
}

/** Total de cotas que existem hoje, lido do contrato. */
export async function cotasNaRede(): Promise<number> {
  return Number(BigInt(await rpc<string>("eth_call", [{ to: REDE.contrato, data: SELETOR_TOTAL }, "latest"])));
}

export const linkTx = (hash: string) => `${REDE.explorador}/tx/${hash}`;
export const linkContrato = () => `${REDE.explorador}/address/${REDE.contrato}`;

/** Link público do recibo: abre a tela de conferência, sem login. */
export const linkVerificacao = (txid: string, txHash: string) =>
  `${location.origin}/app/?verificar=${encodeURIComponent(txid)}&tx=${encodeURIComponent(txHash)}`;
