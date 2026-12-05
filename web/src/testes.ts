// Cenários de teste ao vivo: usados pela tela Bastidores (dentro do app) e pela landing page (/sobre/).
// Cada teste tem 3 etapas, que a landing deixa a pessoa executar uma a uma:
//   1. gerarPix      → cria uma cobrança Pix de R$ 10 de verdade na API
//   2. simularBanco  → o simulador assina e envia o(s) aviso(s) de pagamento do jeito do cenário
//   3. conferir      → espera o processamento e compara estado final + emissões na rede com o esperado
import { api, type Cobranca, type LinhaDoTempo } from "./api";
import type { Caso } from "./casosTeste";

export { CASOS, type Caso, type LinhaAviso } from "./casosTeste";

export type RespostaAviso = { http: number; resultado: string; mensagem?: string };

export type Envio = {
  respostas: RespostaAviso[];
  /** "ACEITO", "IGNORADO_… ×9" */
  resumo: string[];
};

export type Conferencia = { cob: Cobranca; linha: LinhaDoTempo; passou: boolean };

export type Resultado = {
  rodando: boolean;
  erro?: string;
  respostas?: string[];
  enviados?: number;
  cob?: Cobranca;
  linha?: LinhaDoTempo;
  ms?: number;
  passou?: boolean;
};

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Etapa 1: cria uma cobrança Pix de R$ 10 na API. */
export const gerarPix = () => api.criarCobranca(1000);

/** Etapa 2: o simulador do banco assina e envia o(s) aviso(s) do cenário. */
export async function simularBanco(caso: Caso, cob: Cobranca): Promise<Envio> {
  const pag = await api.pagarDemo(cob.txid, caso.cenario);
  const contagem = new Map<string, number>();
  for (const r of pag.respostas) {
    const k = r.resultado ?? `HTTP ${r.http}`;
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  return { respostas: pag.respostas, resumo: [...contagem].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)) };
}

/** Etapa 3: espera o processamento (emissão na rede, se houver) e compara com o esperado. */
export async function conferir(caso: Caso, cob: Cobranca): Promise<Conferencia> {
  let atual = cob;
  const limite = Date.now() + (caso.emissoes ? 45_000 : 2_500);
  while (Date.now() < limite) {
    atual = await api.cobranca(cob.txid);
    if (atual.concluida || atual.falha) break;
    await esperar(600);
  }
  const linha = await api.linhaDoTempoCobranca(cob.txid);
  const passou = linha.resumo.emissoes_confirmadas === caso.emissoes && atual.estado === caso.estadoFinal;
  return { cob: atual, linha, passou };
}

/** As três etapas de uma vez (usado pela tela Bastidores). */
export async function rodarCaso(caso: Caso): Promise<Resultado> {
  const t0 = Date.now();
  const cob = await gerarPix();
  const envio = await simularBanco(caso, cob);
  const c = await conferir(caso, cob);
  return {
    rodando: false,
    respostas: envio.resumo,
    enviados: envio.respostas.length,
    cob: c.cob,
    linha: c.linha,
    ms: Date.now() - t0,
    passou: c.passou,
  };
}
