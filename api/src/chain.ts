import { randomBytes } from "node:crypto";
import { Contract, JsonRpcProvider, Transaction, Wallet, id, verifyTypedData } from "ethers";

export type StatusTx = "CONFIRMADA" | "PENDENTE" | "FALHOU" | "DESCONHECIDA";

/** Transação já assinada, com hash conhecido ANTES de ser transmitida. */
export type TxPreparada = { hash: string; bruta: string };

/** Domínio EIP-712 do contrato (o que a carteira assina no resgate). */
export type Dominio = { name: string; version: string; chainId: bigint; verifyingContract: string };

/** Formato EXATO do resgate no contrato: Resgate(address titular,uint256 cotas,uint256 nonce,uint256 prazo,string mensagem) */
export const TIPOS_RESGATE = {
  Resgate: [
    { name: "titular", type: "address" },
    { name: "cotas", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "prazo", type: "uint256" },
    { name: "mensagem", type: "string" },
  ],
};

/** Evidência on-chain de um resgate, usada pelo verificador antes de liberar o pagamento. */
export type ProvaResgate = {
  status: StatusTx;
  /** Endereço do contrato que emitiu os eventos (tem que ser o NOSSO contrato). */
  contratos: string[];
  eventos: { titular: string; quantidade: number; nonce: bigint; mensagem: string; logIndex: number }[];
  bloco: number | null;
  /** Hora do bloco (segundos Unix): define o valor de cota vigente. */
  timestampS: number | null;
};

export type PedidoResgate = {
  titular: string;
  cotas: number;
  /** segundos Unix */
  prazo: number;
  mensagem: string;
  assinatura: string;
};

/**
 * O que a API precisa da rede. Duas implementações:
 * - RedeEthers: contrato real (Base Sepolia ou blockchain local do Hardhat)
 * - RedeFalsa: em memória, para desenvolver e testar sem depender da testnet
 */
export interface Rede {
  nome: string;
  /** O contrato já marcou esse pagamento como processado? (idempotência on-chain) */
  jaEmitido(paymentId: string): Promise<boolean>;
  /** Hash da emissão de um pagamento já processado (lendo o evento CotaEmitida). */
  hashDaEmissao(paymentId: string): Promise<string | null>;
  prepararEmissao(paymentId: string, para: string, cotas: number): Promise<TxPreparada>;
  /** Cotas que o endereço tem hoje, segundo o contrato. */
  saldo(endereco: string): Promise<number>;
  dominio(): Promise<Dominio>;
  /** Próximo nonce de resgate do titular (cada assinatura vale uma vez só). */
  nonceDe(titular: string): Promise<bigint>;
  prepararResgate(p: PedidoResgate): Promise<TxPreparada>;
  /** ETH (em wei) da carteira do servidor, que paga o gás de emissões e resgates. */
  saldoGas(): Promise<{ endereco: string; wei: bigint }>;
  /** O que a REDE diz sobre uma transação de resgate (lido do recibo e dos eventos, não do nosso banco). */
  lerResgate(hash: string): Promise<ProvaResgate>;
  transmitir(tx: TxPreparada): Promise<void>;
  status(hash: string): Promise<StatusTx>;
  aguardar(hash: string, timeoutMs: number): Promise<StatusTx>;
}

/**
 * Nome da trava que serializa TODAS as transações da carteira do servidor (emissões do worker e
 * resgates da API): preparar (pega o nonce) → gravar o hash → transmitir, uma de cada vez.
 */
export const TRAVA_CARTEIRA = "carteira-servidor";

/** paymentId determinístico: o mesmo Pix gera sempre o mesmo id no contrato. */
export const paymentIdDe = (txid: string) => id(`pix:${txid}`);

// ------------------------------------------------------------------

const ABI = [
  "function emitir(bytes32 paymentId, address para, uint256 qtd)",
  "function pagamentoProcessado(bytes32) view returns (bool)",
  "function resgatar(address titular, uint256 cotas, uint256 prazo, string mensagem, bytes assinatura)",
  "function nonces(address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "event CotaEmitida(bytes32 indexed paymentId, address indexed para, uint256 quantidade)",
  "event CotaResgatada(address indexed titular, uint256 quantidade, uint256 nonce, string mensagem)",
];

export class RedeEthers implements Rede {
  nome: string;
  provider: JsonRpcProvider;
  minter: Wallet;
  contrato: Contract;
  blocoDeploy: number;
  private dominioCache?: Dominio;

  constructor(o: { nome: string; rpcUrl: string; minterPrivateKey: string; contractAddress: string; blocoDeploy: number }) {
    this.nome = o.nome;
    this.provider = new JsonRpcProvider(o.rpcUrl);
    // padrão do ethers é 4 s; Base Sepolia faz bloco a cada ~2 s, então 1 s economiza segundos no cronômetro
    this.provider.pollingInterval = 1000;
    this.minter = new Wallet(o.minterPrivateKey, this.provider);
    this.contrato = new Contract(o.contractAddress, ABI, this.minter);
    this.blocoDeploy = o.blocoDeploy;
  }

  async jaEmitido(paymentId: string) {
    return (await this.contrato.getFunction("pagamentoProcessado")(paymentId)) as boolean;
  }

  async hashDaEmissao(paymentId: string) {
    const filtro = this.contrato.filters.CotaEmitida(paymentId);
    const logs = await this.contrato.queryFilter(filtro, this.blocoDeploy, "latest");
    return logs[0]?.transactionHash ?? null;
  }

  /**
   * Próximo nonce que ESTE processo sabe que é livre. O RPC (Alchemy) tem vários nós e às vezes
   * responde um "pending" atrasado logo depois de um envio; guardando aqui, duas transações seguidas
   * nunca recebem o mesmo número. Quem chama precisa estar dentro de db.comTrava("carteira-servidor").
   */
  private proximoNonce = 0;
  private noncePorHash = new Map<string, number>();

  /** Assina uma chamada ao contrato SEM transmitir: o hash já fica conhecido. */
  private async assinarChamada(funcao: string, args: unknown[]): Promise<TxPreparada> {
    const base = await this.contrato.getFunction(funcao).populateTransaction(...args);
    const naRede = await this.provider.getTransactionCount(this.minter.address, "pending");
    const nonce = Math.max(naRede, this.proximoNonce);
    const completa = await this.minter.populateTransaction({ ...base, nonce }); // gás, chainId
    const bruta = await this.minter.signTransaction(completa);
    const hash = Transaction.from(bruta).hash!;
    this.noncePorHash.set(hash, nonce);
    return { hash, bruta };
  }

  async prepararEmissao(paymentId: string, para: string, cotas: number) {
    return this.assinarChamada("emitir", [paymentId, para, cotas]);
  }

  async saldo(endereco: string) {
    return Number(await this.contrato.getFunction("balanceOf")(endereco));
  }

  async dominio(): Promise<Dominio> {
    if (!this.dominioCache) {
      this.dominioCache = {
        name: "CotaFundo",
        version: "1",
        chainId: (await this.provider.getNetwork()).chainId,
        verifyingContract: await this.contrato.getAddress(),
      };
    }
    return this.dominioCache;
  }

  async nonceDe(titular: string) {
    return (await this.contrato.getFunction("nonces")(titular)) as bigint;
  }

  async prepararResgate(p: PedidoResgate) {
    return this.assinarChamada("resgatar", [p.titular, p.cotas, p.prazo, p.mensagem, p.assinatura]);
  }

  async saldoGas() {
    return { endereco: this.minter.address, wei: await this.provider.getBalance(this.minter.address) };
  }

  async lerResgate(hash: string): Promise<ProvaResgate> {
    const r = await this.provider.getTransactionReceipt(hash);
    if (!r) return { status: await this.status(hash), contratos: [], eventos: [], bloco: null, timestampS: null };
    const eventos: ProvaResgate["eventos"] = [];
    const contratos = new Set<string>();
    for (const log of r.logs) {
      let ev;
      try {
        ev = this.contrato.interface.parseLog(log);
      } catch {
        continue;
      }
      if (ev?.name !== "CotaResgatada") continue;
      contratos.add(log.address);
      eventos.push({
        titular: ev.args.titular,
        quantidade: Number(ev.args.quantidade),
        nonce: ev.args.nonce,
        mensagem: ev.args.mensagem,
        logIndex: log.index,
      });
    }
    const bloco = await this.provider.getBlock(r.blockNumber);
    return {
      status: r.status === 1 ? "CONFIRMADA" : "FALHOU",
      contratos: [...contratos],
      eventos,
      bloco: r.blockNumber,
      timestampS: bloco?.timestamp ?? null,
    };
  }

  async transmitir(tx: TxPreparada) {
    try {
      await this.provider.broadcastTransaction(tx.bruta);
    } catch (e: any) {
      const msg = String(e?.message);
      // "já conhecida": pode ser a MESMA transação enviada de novo (ok) ou OUTRA com o mesmo nonce (não ok).
      // Só aceita se a rede conhece exatamente este hash.
      if (!/already known|nonce too low|already imported|replacement/i.test(msg)) throw e;
      if (!(await this.provider.getTransaction(tx.hash))) {
        this.proximoNonce = 0; // força reler o nonce da rede na próxima
        throw new Error(`Conflito de sequência na carteira do servidor; vamos tentar de novo (${msg.slice(0, 80)})`);
      }
    }
    const n = this.noncePorHash.get(tx.hash);
    if (n !== undefined) {
      this.proximoNonce = Math.max(this.proximoNonce, n + 1);
      this.noncePorHash.delete(tx.hash);
    }
  }

  async status(hash: string): Promise<StatusTx> {
    const r = await this.provider.getTransactionReceipt(hash);
    if (r) return r.status === 1 ? "CONFIRMADA" : "FALHOU";
    return (await this.provider.getTransaction(hash)) ? "PENDENTE" : "DESCONHECIDA";
  }

  async aguardar(hash: string, timeoutMs: number): Promise<StatusTx> {
    try {
      const r = await this.provider.waitForTransaction(hash, 1, timeoutMs);
      if (!r) return "PENDENTE";
      return r.status === 1 ? "CONFIRMADA" : "FALHOU";
    } catch (e: any) {
      if (e?.code === "TIMEOUT") return "PENDENTE";
      throw e;
    }
  }
}

// ------------------------------------------------------------------

type TxFalsa =
  | { tipo: "emissao"; paymentId: string; para: string; cotas: number }
  | ({ tipo: "resgate" } & PedidoResgate);
type TxNaRede = TxFalsa & { mineraEm: number; status?: "CONFIRMADA" | "FALHOU" };

/** Imita o contrato: emissão única por paymentId e resgate com assinatura EIP-712, nonce, prazo e saldo. */
export class RedeFalsa implements Rede {
  nome = "rede-falsa-local";
  latenciaMs: number;
  foraDoAr = false;
  /** Quantas emissões REALMENTE aconteceram (os testes conferem isso). */
  emissoes: { paymentId: string; para: string; cotas: number; hash: string }[] = [];
  /** Quantos resgates REALMENTE queimaram cotas. */
  resgates: { titular: string; cotas: number; hash: string }[] = [];
  private processados = new Map<string, string>();
  private saldos = new Map<string, number>();
  private nonces = new Map<string, bigint>();
  private txs = new Map<string, TxNaRede>();
  private preparadas = new Map<string, TxFalsa>();
  private dom: Dominio = {
    name: "CotaFundo",
    version: "1",
    chainId: 31337n,
    verifyingContract: "0x000000000000000000000000000000000000C07A",
  };

  constructor(latenciaMs = 300) {
    this.latenciaMs = latenciaMs;
  }

  /**
   * A rede falsa vive em memória, mas o banco (PGlite) fica em disco: sem isto, cada reinício da API
   * (ex.: `node --watch`) zerava os saldos enquanto o histórico continuava lá. Reaplica o que o banco
   * diz que JÁ foi confirmado na rede: emissões, resgates queimados e nonces usados.
   */
  restaurar(estado: {
    emissoes: { txid: string; carteira: string; cotas: number; tx_hash: string | null }[];
    resgates: { carteira: string; cotas: number }[];
  }) {
    for (const e of estado.emissoes) {
      const pid = paymentIdDe(e.txid);
      if (this.processados.has(pid)) continue;
      const hash = e.tx_hash ?? pid;
      this.processados.set(pid, hash);
      const k = this.chave(e.carteira);
      this.saldos.set(k, (this.saldos.get(k) ?? 0) + e.cotas);
    }
    for (const r of estado.resgates) {
      const k = this.chave(r.carteira);
      this.saldos.set(k, Math.max(0, (this.saldos.get(k) ?? 0) - r.cotas));
      this.nonces.set(k, (this.nonces.get(k) ?? 0n) + 1n);
    }
  }

  private checarRede() {
    if (this.foraDoAr) throw new Error("RPC indisponível (simulado)");
  }

  private chave = (endereco: string) => endereco.toLowerCase();

  private minerar() {
    const agora = Date.now();
    for (const [hash, tx] of this.txs) {
      if (tx.status || agora < tx.mineraEm) continue;
      tx.status = this.executar(tx, hash) ? "CONFIRMADA" : "FALHOU";
    }
  }

  /** Mesmas regras do CotaFundo.sol. false = a transação reverteria. */
  private executar(tx: TxNaRede, hash: string): boolean {
    if (tx.tipo === "emissao") {
      if (this.processados.has(tx.paymentId)) return false; // "PagamentoJaProcessado"
      this.processados.set(tx.paymentId, hash);
      const k = this.chave(tx.para);
      this.saldos.set(k, (this.saldos.get(k) ?? 0) + tx.cotas);
      this.emissoes.push({ paymentId: tx.paymentId, para: tx.para, cotas: tx.cotas, hash });
      return true;
    }
    const k = this.chave(tx.titular);
    if (tx.cotas <= 0 || Date.now() / 1000 > tx.prazo) return false;
    const nonce = this.nonces.get(k) ?? 0n;
    let assinante = "";
    try {
      assinante = verifyTypedData(
        this.dom,
        TIPOS_RESGATE,
        { titular: tx.titular, cotas: tx.cotas, nonce, prazo: tx.prazo, mensagem: tx.mensagem },
        tx.assinatura,
      );
    } catch {
      return false;
    }
    if (this.chave(assinante) !== k) return false; // "AssinaturaInvalida"
    const saldo = this.saldos.get(k) ?? 0;
    if (saldo < tx.cotas) return false; // "ERC20InsufficientBalance"
    this.saldos.set(k, saldo - tx.cotas);
    this.nonces.set(k, nonce + 1n);
    this.resgates.push({ titular: tx.titular, cotas: tx.cotas, hash });
    this.provasResgate.set(hash, {
      titular: tx.titular,
      quantidade: tx.cotas,
      nonce,
      mensagem: tx.mensagem,
      logIndex: 0,
      bloco: ++this.blocoAtual,
      timestampS: Math.floor(Date.now() / 1000),
    });
    return true;
  }

  /**
   * Imita o problema do nonce: na rede real, se duas transações do servidor forem montadas ao mesmo
   * tempo (entre preparar e transmitir), as duas pegam o mesmo número e uma é recusada.
   * Aqui contamos quantas vezes isso teria acontecido; o teste da fila exige zero.
   */
  sobreposicoes = 0;
  /** Atraso artificial ao preparar (deixa a corrida visível nos testes). */
  atrasoPreparoMs = 0;
  private abertas = new Set<string>();

  private async preparar(tx: TxFalsa): Promise<TxPreparada> {
    const hash = "0x" + randomBytes(32).toString("hex");
    if (this.abertas.size > 0) this.sobreposicoes++;
    this.abertas.add(hash);
    if (this.atrasoPreparoMs) await new Promise((r) => setTimeout(r, this.atrasoPreparoMs));
    this.preparadas.set(hash, tx);
    return { hash, bruta: hash };
  }

  async jaEmitido(paymentId: string) {
    this.checarRede();
    this.minerar();
    return this.processados.has(paymentId);
  }

  async hashDaEmissao(paymentId: string) {
    this.checarRede();
    this.minerar();
    return this.processados.get(paymentId) ?? null;
  }

  async prepararEmissao(paymentId: string, para: string, cotas: number) {
    return this.preparar({ tipo: "emissao", paymentId, para, cotas });
  }

  async saldo(endereco: string) {
    this.checarRede();
    this.minerar();
    return this.saldos.get(this.chave(endereco)) ?? 0;
  }

  async dominio() {
    return this.dom;
  }

  async nonceDe(titular: string) {
    this.checarRede();
    this.minerar();
    return this.nonces.get(this.chave(titular)) ?? 0n;
  }

  async prepararResgate(p: PedidoResgate) {
    this.checarRede();
    return this.preparar({ tipo: "resgate", ...p });
  }

  private blocoAtual = 0;
  /** Evento CotaResgatada de cada resgate que deu certo (os testes podem adulterar para simular fraude). */
  provasResgate = new Map<
    string,
    { titular: string; quantidade: number; nonce: bigint; mensagem: string; logIndex: number; bloco: number; timestampS: number }
  >();

  async lerResgate(hash: string): Promise<ProvaResgate> {
    const status = await this.status(hash);
    const p = this.provasResgate.get(hash);
    if (status !== "CONFIRMADA" || !p) return { status, contratos: [], eventos: [], bloco: null, timestampS: null };
    const { bloco, timestampS, ...evento } = p;
    return { status, contratos: [this.dom.verifyingContract], eventos: [evento], bloco, timestampS };
  }

  /** Os testes mudam isso para simular gás acabando. */
  gasWei = 10n ** 18n;
  async saldoGas() {
    this.checarRede();
    return { endereco: "0x000000000000000000000000000000000000F4C3", wei: this.gasWei };
  }

  async transmitir(tx: TxPreparada) {
    this.abertas.delete(tx.hash);
    this.checarRede();
    const p = this.preparadas.get(tx.hash);
    if (!p) throw new Error("transação desconhecida");
    if (!this.txs.has(tx.hash)) this.txs.set(tx.hash, { ...p, mineraEm: Date.now() + this.latenciaMs });
  }

  async status(hash: string): Promise<StatusTx> {
    this.checarRede();
    this.minerar();
    const tx = this.txs.get(hash);
    if (!tx) return "DESCONHECIDA";
    return tx.status ?? "PENDENTE";
  }

  async aguardar(hash: string, timeoutMs: number): Promise<StatusTx> {
    const fim = Date.now() + timeoutMs;
    for (;;) {
      const s = await this.status(hash);
      if (s !== "PENDENTE" || Date.now() >= fim) return s;
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}
