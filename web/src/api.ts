// Cliente da API (pasta api/). Toda mensagem de erro já vem em português do servidor.
import { modoTesteLocal, TOKEN_TESTE_LOCAL } from "./modoTesteLocal";

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "http://localhost:3001";

export class ErroApi extends Error {
  constructor(
    public http: number,
    public codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

let token: string | null = lerToken();

function lerToken() {
  try {
    return sessionStorage.getItem("sessao");
  } catch {
    return null;
  }
}

export function definirToken(t: string | null, persistir = true) {
  token = t;
  if (!persistir) return;
  try {
    if (t) sessionStorage.setItem("sessao", t);
    else sessionStorage.removeItem("sessao");
  } catch {
    /* navegador sem storage: a sessão vive só nesta aba */
  }
}

export const temSessao = () => token !== null;
const ehTesteLocal = () => token === TOKEN_TESTE_LOCAL;
/** true quando a sessão é a demo simulada no navegador (sem servidor e sem blockchain). */
export const emModoLocal = ehTesteLocal;

/** Tempo máximo de espera de qualquer chamada. Sem isso, um servidor que não responde deixa a tela girando. */
const TEMPO_MAXIMO_MS = 25_000;
/** "Entrar sem conta" espera menos: depois disso abre a demo local, avisando que é simulada. */
export const TEMPO_MAXIMO_DEMO_MS = 10_000;

/**
 * Acorda a API e o banco (plano gratuito dorme quando ninguém usa) enquanto a pessoa lê a tela inicial.
 * Sem isso, quem pagava o "despertar" era o clique de login.
 */
export function aquecer() {
  fetch(BASE + "/ping").catch(() => {});
}

async function chamar<T>(
  metodo: "GET" | "POST",
  caminho: string,
  corpo?: unknown,
  tempoMaximoMs = TEMPO_MAXIMO_MS,
): Promise<T> {
  const controle = new AbortController();
  let esgotou = false;
  const relogio = setTimeout(() => {
    esgotou = true;
    controle.abort();
  }, tempoMaximoMs);
  let r: Response;
  let texto: string;
  try {
    r = await fetch(BASE + caminho, {
      method: metodo,
      headers: {
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: controle.signal,
    });
    // O corpo também pode travar ou ser cortado depois do 200: a leitura fica dentro do mesmo tempo máximo
    // e uma falha aqui (abort ou conexão caída) vai para o catch abaixo, em vez de virar um objeto vazio.
    texto = await r.text();
  } catch {
    if (esgotou) {
      throw new ErroApi(0, "TEMPO_ESGOTADO", "O servidor demorou demais para responder. Tente de novo em instantes.");
    }
    throw new ErroApi(0, "SEM_CONEXAO", "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.");
  } finally {
    clearTimeout(relogio);
  }
  let dados: any;
  try {
    dados = texto ? JSON.parse(texto) : {};
  } catch {
    dados = null;
  }
  if (!r.ok) {
    if (r.status === 401) definirToken(null);
    throw new ErroApi(r.status, dados?.erro ?? "ERRO", dados?.mensagem ?? "Algo deu errado. Tente de novo.");
  }
  // 200 com corpo que não é JSON de objeto (cortado, HTML de proxy etc.) não é sucesso
  if (!dados || typeof dados !== "object") {
    throw new ErroApi(r.status, "RESPOSTA_INVALIDA", "O servidor respondeu de um jeito inesperado. Tente de novo em instantes.");
  }
  return dados as T;
}

/** Login só vale com um token de verdade. Sem isso, nada de abrir a carteira. */
function exigirToken<R extends { token?: unknown }>(r: R): R & { token: string } {
  if (typeof r.token !== "string" || r.token.length === 0) {
    throw new ErroApi(0, "RESPOSTA_INVALIDA", "O servidor não confirmou o seu acesso. Tente de novo em instantes.");
  }
  return r as R & { token: string };
}

// ---------------------------------------------------------------- tipos

export type Recibo = {
  id_pagamento: string;
  valor_centavos: number;
  cotas: number;
  estado: string;
  rede: string;
  tx_hash: string | null;
  comprovante_url: string | null;
};

export type Cobranca = {
  txid: string;
  estado: string;
  mensagem: string;
  devolucao: { valor_centavos: number; motivo: string; estado: string; aviso: string } | null;
  etapa: number | null;
  concluida: boolean;
  falha: boolean;
  valor_centavos: number;
  cotas: number;
  vence_em: string;
  iniciado_em: string;
  confirmado_em: string | null;
  duracao_ms: number | null;
  pix_copia_e_cola: string;
  recibo: Recibo | null;
};

export type Verificacao = { regra: string; ok: boolean; detalhe: string };

export type Resgate = {
  id: string;
  estado: string;
  mensagem: string;
  mensagem_para_assinar: string;
  cotas: number;
  valor_centavos: number;
  prazo: string;
  concluido: boolean;
  falha: boolean;
  pagamento: { estado: string; valor_centavos: number; verificacoes: Verificacao[]; aviso: string } | null;
  recibo: {
    id_resgate: string;
    cotas: number;
    valor_centavos: number;
    rede: string;
    tx_hash: string | null;
    comprovante_url: string | null;
    aviso: string;
  } | null;
};

export type Movimento = {
  id: string;
  tipo: "INVESTIMENTO" | "RESGATE";
  cotas: number;
  valor_centavos: number;
  estado: string;
  quando: string;
  tx_hash: string | null;
};

export type Carteira = {
  email: string;
  cotas: number;
  cotas_disponiveis_para_resgate: number;
  valor_centavos: number;
  valor_cota_centavos: number;
  limites_hoje: {
    investimento: { limite_centavos: number; usado_centavos: number; disponivel_centavos: number };
    resgate: { limite_centavos: number; usado_centavos: number; disponivel_centavos: number };
  };
  historico: Movimento[];
};

export type LinhaDoTempo = {
  estado: string;
  resumo: {
    avisos_de_pagamento_recebidos: number;
    avisos_aceitos: number;
    avisos_ignorados_ou_repetidos: number;
    emissoes_enviadas: number;
    emissoes_confirmadas: number;
  };
  eventos: ({ evento: string; ms_desde_o_inicio: number } & Record<string, unknown>)[];
};

export type Transparencia = {
  em: string;
  rede: string;
  contrato: string | null;
  valor_cota_centavos: number;
  registro: {
    cotas_emitidas: number;
    cotas_resgatadas: number;
    cotas_em_circulacao: number;
    cotas_em_resgate: number;
    investidores: number;
  };
  custodia: {
    saldo_centavos: number;
    entradas_centavos: number;
    saidas_centavos: number;
    resgates_a_pagar_centavos: number;
    aviso: string;
  };
};

export type Cenario = "normal" | "duplicado" | "rajada" | "assinatura_falsa" | "replay" | "valor_errado" | "vencida";

// ---------------------------------------------------------------- rotas

export const api = {
  pedirCodigo: (email: string) =>
    chamar<{ desafio_id: string; mensagem: string; codigo_demo?: string }>("POST", "/login", { email }),
  verificarCodigo: (desafio_id: string, codigo: string) =>
    chamar<{ token: string; novo: boolean }>("POST", "/login/verificar", { desafio_id, codigo }).then(exigirToken),
  /**
   * "Entrar sem conta": tenta o servidor por até TEMPO_MAXIMO_DEMO_MS. Se ele não responder, estiver fora do ar
   * ou devolver erro de servidor, abre a demo simulada no navegador (local: true), que não grava nada na rede.
   * Erros de pedido (ex.: 429, muitas tentativas) continuam aparecendo para a pessoa.
   */
  entrarDemo: async (): Promise<{ token: string; novo: boolean; local: boolean }> => {
    try {
      const r = exigirToken(
        await chamar<{ token: string; novo: boolean }>("POST", "/login/demo", {}, TEMPO_MAXIMO_DEMO_MS),
      );
      return { ...r, local: false };
    } catch (e) {
      const caiu =
        e instanceof ErroApi &&
        (e.codigo === "SEM_CONEXAO" ||
          e.codigo === "TEMPO_ESGOTADO" ||
          e.codigo === "RESPOSTA_INVALIDA" ||
          e.http === 404 ||
          e.http >= 500);
      if (caiu) return { ...modoTesteLocal.iniciar(), local: true };
      throw e;
    }
  },
  opcoesLoginPasskey: () => chamar<{ desafio_id: string; opcoes: any }>("POST", "/login/passkey/opcoes", {}),
  entrarComPasskey: (desafio_id: string, resposta: unknown) =>
    chamar<{ token: string }>("POST", "/login/passkey/verificar", { desafio_id, resposta }).then(exigirToken),
  opcoesCadastroPasskey: () => {
    if (ehTesteLocal()) {
      return Promise.reject(
        new ErroApi(400, "MODO_TESTE_LOCAL", "Biometria precisa do servidor ativo. No modo de testes local você entra direto sem conta."),
      );
    }
    return chamar<{ desafio_id: string; opcoes: any }>("POST", "/passkeys/opcoes", {});
  },
  cadastrarPasskey: (desafio_id: string, resposta: unknown) =>
    chamar<{ mensagem: string }>("POST", "/passkeys", { desafio_id, resposta }),

  carteira: () => (ehTesteLocal() ? Promise.resolve(modoTesteLocal.carteira()) : chamar<Carteira>("GET", "/carteira")),
  transparencia: () =>
    ehTesteLocal() ? Promise.resolve(modoTesteLocal.transparencia()) : chamar<Transparencia>("GET", "/transparencia"),

  criarCobranca: (valor_centavos: number) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.criarCobranca(valor_centavos))
      : chamar<Cobranca>("POST", "/cobrancas", { valor_centavos }),
  cobranca: (txid: string) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.cobranca(txid))
      : chamar<Cobranca>("GET", `/cobrancas/${encodeURIComponent(txid)}`),
  linhaDoTempoCobranca: (txid: string) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.linhaDoTempoCobranca(txid))
      : chamar<LinhaDoTempo>("GET", `/cobrancas/${encodeURIComponent(txid)}/linha-do-tempo`),
  pagarDemo: (txid: string, cenario: Cenario) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.pagarDemo(txid, cenario))
      : chamar<{ cenario: string; respostas: { http: number; resultado: string; mensagem?: string }[] }>(
          "POST",
          `/demo/pix/${encodeURIComponent(txid)}/pagar`,
          { cenario },
        ),

  pedirResgate: (cotas: number) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.pedirResgate(cotas))
      : chamar<Resgate>("POST", "/resgates", { cotas }),
  confirmarResgate: (id: string) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.confirmarResgate(id))
      : chamar<Resgate>("POST", `/resgates/${encodeURIComponent(id)}/confirmar`),
  resgate: (id: string) =>
    ehTesteLocal()
      ? Promise.resolve().then(() => modoTesteLocal.resgate(id))
      : chamar<Resgate>("GET", `/resgates/${encodeURIComponent(id)}`),
};
