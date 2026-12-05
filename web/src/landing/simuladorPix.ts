// Simulação isolada dos cenários de teste, para a seção "Testes" da landing.
//
// Cada execução cria um ambiente NOVO, só em memória: banco (simulador do Pix), servidor e contrato.
// Nada aqui chama a API, lê ou grava storage, ou toca a carteira do app. O resultado não é escrito à mão:
// os avisos são assinados de verdade (HMAC-SHA256 do WebCrypto) e passam pelas mesmas regras do servidor
// em api/src/pagamentos.ts (receberWebhookPix) e api/src/cripto.ts (verificarWebhook):
//   1. assinatura HMAC sobre "timestamp.corpo", comparada em tempo constante
//   2. horário do aviso dentro de 5 minutos (anti-replay)
//   3. id do evento único (aviso repetido é reconhecido)
//   4. a cobrança é travada e só sai de COBRANCA_CRIADA uma vez (avisos simultâneos entram em fila)
//   5. vencimento e valor conferidos; divergência vira devolução, nunca cota
//   6. fila de emissão única por Pix; o contrato recusa o mesmo pagamento duas vezes
// O cenário só decide o que o BANCO envia (igual a POST /demo/pix/:txid/pagar em api/src/app.ts).
import type { Cenario } from "../api";

const VALOR_COTA = 1000; // R$ 10,00
const TOLERANCIA_S = 300; // api/src/config.ts: toleranciaWebhookS
const VALIDADE_COBRANCA_S = 600; // api/src/config.ts: validadeCobrancaS
const ALFANUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export type RespostaAviso = { http: number; resultado: string };

type CobrancaSim = {
  txid: string;
  estado: string;
  valor_centavos: number;
  cotas: number;
  vence_em: number;
  pago_em: number | null;
};

type Movimento = { tipo: "ENTRADA_PIX" | "SAIDA_DEVOLUCAO"; ref: string; valor_centavos: number };

export type Observado = {
  txid: string;
  estado: string;
  respostas: RespostaAviso[];
  avisosEnviados: number;
  avisosAceitos: number;
  emissoesNoContrato: number;
  tentativasRecusadasPeloContrato: number;
  devolucaoCentavos: number | null;
  custodiaCentavos: number;
  ms: number;
};

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function bytesAleatorios(n: number) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

const hex = (buf: ArrayBuffer | Uint8Array) =>
  Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

function novoTxid() {
  let s = "";
  for (const b of bytesAleatorios(32)) s += ALFANUM[b % ALFANUM.length];
  return s;
}

function novoIdEvento() {
  return "evt_" + (crypto.randomUUID ? crypto.randomUUID() : hex(bytesAleatorios(16)));
}

async function hmacHex(segredo: string, texto: string) {
  const enc = new TextEncoder();
  const chave = await crypto.subtle.importKey("raw", enc.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", chave, enc.encode(texto)));
}

/** Comparação em tempo constante, como timingSafeEqual no servidor. */
function iguaisTempoConstante(a: string, b: string) {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

/** Um ambiente inteiro, isolado: só existe enquanto a execução do cenário durar. */
function criarAmbiente() {
  const segredoBanco = hex(bytesAleatorios(32));

  // ---------------------------------------------------------------- "banco de dados" do servidor
  const cobrancas = new Map<string, CobrancaSim>();
  const webhooksRecebidos = new Map<string, string>(); // id do evento → resultado
  const webhooksRejeitados: { motivo: string }[] = [];
  const outbox: string[] = []; // fila de emissão, UNIQUE(txid)
  const custodia = new Map<string, Movimento>(); // UNIQUE(tipo, ref)
  const devolucoes = new Map<string, number>(); // UNIQUE(txid)
  const travas = new Map<string, Promise<unknown>>();

  /** SELECT … FOR UPDATE: quem chega depois espera quem já está mexendo na mesma cobrança. */
  function travar<T>(txid: string, fn: () => Promise<T>): Promise<T> {
    const anterior = travas.get(txid) ?? Promise.resolve();
    const atual = anterior.then(fn, fn);
    travas.set(txid, atual.catch(() => {}));
    return atual;
  }

  const lancar = (m: Movimento) => {
    const k = `${m.tipo}:${m.ref}`;
    if (!custodia.has(k)) custodia.set(k, m);
  };

  // ---------------------------------------------------------------- contrato (CotaFundo, simulado)
  const processados = new Set<string>(); // pagamentoProcessado[paymentId]
  const eventosEmitida: { paymentId: string; cotas: number }[] = [];
  let recusasContrato = 0;
  async function paymentIdDe(txid: string) {
    return "0x" + hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`pix:${txid}`)));
  }
  async function emitir(paymentId: string, cotas: number) {
    await esperar(120); // "bloco"
    if (processados.has(paymentId)) {
      recusasContrato++;
      throw new Error("PAGAMENTO_JA_PROCESSADO");
    }
    processados.add(paymentId);
    eventosEmitida.push({ paymentId, cotas });
  }

  // ---------------------------------------------------------------- servidor
  function criarCobranca(valor_centavos: number, agora: number): CobrancaSim {
    const c: CobrancaSim = {
      txid: novoTxid(),
      estado: "COBRANCA_CRIADA",
      valor_centavos,
      cotas: Math.floor(valor_centavos / VALOR_COTA),
      vence_em: agora + VALIDADE_COBRANCA_S * 1000,
      pago_em: null,
    };
    cobrancas.set(c.txid, c);
    return c;
  }

  async function receberWebhook(corpo: string, cab: { timestamp: string; assinatura: string }): Promise<RespostaAviso> {
    const rejeitar = (http: number, motivo: string) => {
      webhooksRejeitados.push({ motivo });
      return { http, resultado: motivo };
    };
    if (!/^\d{1,12}$/.test(cab.timestamp)) return rejeitar(401, "TIMESTAMP_INVALIDO");
    const esperada = await hmacHex(segredoBanco, `${cab.timestamp}.${corpo}`);
    if (!iguaisTempoConstante(esperada, cab.assinatura)) return rejeitar(401, "ASSINATURA_INVALIDA");
    if (Math.abs(Date.now() / 1000 - Number(cab.timestamp)) > TOLERANCIA_S) return rejeitar(401, "REPLAY_OU_RELOGIO");

    let ev: { id: string; txid: string; valor_centavos: number; pago_em: string };
    try {
      ev = JSON.parse(corpo);
    } catch {
      return rejeitar(400, "FORMATO_INVALIDO");
    }
    if (!/^[\w-]{8,64}$/.test(ev.id) || !/^[a-zA-Z0-9]{26,35}$/.test(ev.txid) || !Number.isInteger(ev.valor_centavos)) {
      return rejeitar(400, "FORMATO_INVALIDO");
    }

    // id do evento é chave primária: o mesmo aviso de novo não muda nada
    if (webhooksRecebidos.has(ev.id)) return { http: 200, resultado: "REPETIDO" };
    webhooksRecebidos.set(ev.id, "");

    return travar(ev.txid, async () => {
      const marcar = (resultado: string, http = 200) => {
        webhooksRecebidos.set(ev.id, resultado);
        return { http, resultado };
      };
      const c = cobrancas.get(ev.txid);
      if (!c) return marcar("COBRANCA_INEXISTENTE", 404);
      // lê a cobrança e só decide depois de outra ida ao banco de dados (como a consulta de devoluções no servidor):
      // sem a trava, avisos simultâneos leriam todos "COBRANCA_CRIADA" aqui e seriam todos aceitos
      const aberta = c.estado === "COBRANCA_CRIADA";
      await esperar(15);
      if (!aberta) return marcar(`IGNORADO_${c.estado}`);

      const devolver = () => {
        if (!devolucoes.has(c.txid)) devolucoes.set(c.txid, ev.valor_centavos);
        lancar({ tipo: "ENTRADA_PIX", ref: c.txid, valor_centavos: ev.valor_centavos });
        lancar({ tipo: "SAIDA_DEVOLUCAO", ref: c.txid, valor_centavos: ev.valor_centavos });
      };
      if (Date.parse(ev.pago_em) > c.vence_em) {
        c.estado = "VENCIDA";
        devolver();
        return marcar("VENCIDA");
      }
      if (ev.valor_centavos !== c.valor_centavos) {
        c.estado = "VALOR_DIVERGENTE";
        devolver();
        return marcar("VALOR_DIVERGENTE");
      }
      c.estado = "PAGAMENTO_CONFIRMADO";
      c.pago_em = Date.parse(ev.pago_em);
      if (!outbox.includes(c.txid)) outbox.push(c.txid); // INSERT … ON CONFLICT (txid) DO NOTHING
      lancar({ tipo: "ENTRADA_PIX", ref: c.txid, valor_centavos: ev.valor_centavos });
      return marcar("ACEITO");
    });
  }

  /** Worker: emite no contrato o que estiver na fila. Uma tarefa por Pix (outbox). */
  async function processarFila() {
    for (const txid of outbox.splice(0)) {
      const c = cobrancas.get(txid)!;
      const pid = await paymentIdDe(txid);
      c.estado = "EMISSAO_ENVIADA";
      try {
        await emitir(pid, c.cotas);
      } catch {
        // recusado pelo contrato: o que vale é o registro dele (a emissão anterior do mesmo Pix, se houver)
      }
      c.estado = processados.has(pid) ? "EMISSAO_CONFIRMADA" : "EMISSAO_FALHOU";
    }
  }

  // ---------------------------------------------------------------- simulador do banco (como api/src/app.ts)
  async function enviar(ev: object, o: { segredo?: string; tsDeslocS?: number } = {}) {
    const corpo = JSON.stringify(ev);
    const ts = String(Math.floor(Date.now() / 1000) + (o.tsDeslocS ?? 0));
    const assinatura = await hmacHex(o.segredo ?? segredoBanco, `${ts}.${corpo}`);
    return receberWebhook(corpo, { timestamp: ts, assinatura });
  }

  async function pagar(txid: string, cenario: Cenario): Promise<RespostaAviso[]> {
    const c = cobrancas.get(txid)!;
    const evento = {
      id: novoIdEvento(),
      txid,
      valor_centavos: cenario === "valor_errado" ? c.valor_centavos - 100 : c.valor_centavos,
      pago_em: new Date(cenario === "vencida" ? c.vence_em + 1000 : Date.now()).toISOString(),
    };
    switch (cenario) {
      case "normal":
      case "valor_errado":
      case "vencida":
        return [await enviar(evento)];
      case "duplicado":
        return [await enviar(evento), await enviar(evento)];
      case "rajada":
        return Promise.all(Array.from({ length: 10 }, () => enviar({ ...evento, id: novoIdEvento() })));
      case "assinatura_falsa":
        return [await enviar(evento, { segredo: hex(bytesAleatorios(32)) })];
      case "replay":
        return [await enviar(evento, { tsDeslocS: -600 })];
    }
  }

  return {
    criarCobranca,
    pagar,
    processarFila,
    async observar(txid: string, respostas: RespostaAviso[], t0: number): Promise<Observado> {
      const c = cobrancas.get(txid)!;
      const pid = await paymentIdDe(txid);
      let saldo = 0;
      for (const m of custodia.values()) saldo += m.tipo === "ENTRADA_PIX" ? m.valor_centavos : -m.valor_centavos;
      return {
        txid,
        estado: c.estado,
        respostas,
        avisosEnviados: respostas.length,
        avisosAceitos: [...webhooksRecebidos.values()].filter((r) => r === "ACEITO").length,
        emissoesNoContrato: eventosEmitida.filter((e) => e.paymentId === pid).length,
        tentativasRecusadasPeloContrato: recusasContrato,
        devolucaoCentavos: devolucoes.get(txid) ?? null,
        custodiaCentavos: saldo,
        ms: Date.now() - t0,
      };
    },
  };
}

/** Roda um cenário do zero, num ambiente só dele, e devolve o que de fato aconteceu. */
export async function executarCenario(cenario: Cenario): Promise<Observado> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Este navegador não oferece criptografia (WebCrypto) nesta página, então o teste não pode assinar os avisos.");
  }
  const t0 = Date.now();
  const amb = criarAmbiente();
  const cob = amb.criarCobranca(VALOR_COTA, Date.now());
  const respostas = await amb.pagar(cob.txid, cenario);
  await amb.processarFila();
  return amb.observar(cob.txid, respostas, t0);
}
