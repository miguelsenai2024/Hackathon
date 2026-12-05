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

/**
 * Acorda a API e o banco (plano gratuito dorme quando ninguém usa) enquanto a pessoa lê a tela inicial.
 * Sem isso, quem pagava o "despertar" era o clique de login.
 */
export function aquecer() {
  fetch(BASE + "/ping").catch(() => {});
}

async function chamar<T>(metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BASE + caminho, {
      method: metodo,
      headers: {
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new ErroApi(0, "SEM_CONEXAO", "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.");
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) definirToken(null);
    throw new ErroApi(r.status, dados.erro ?? "ERRO", dados.mensagem ?? "Algo deu errado. Tente de novo.");
  }
  return dados as T;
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
    chamar<{ token: string; novo: boolean }>("POST", "/login/verificar", { desafio_id, codigo }),
  entrarDemo: async () => {
    try {
      return await chamar<{ token: string; novo: boolean }>("POST", "/login/demo", {});
    } catch (e) {
      if (e instanceof ErroApi && (e.codigo === "SEM_CONEXAO" || e.http === 404)) {
        return modoTesteLocal.iniciar();
      }
      throw e;
    }
  },
  opcoesLoginPasskey: () => chamar<{ desafio_id: string; opcoes: any }>("POST", "/login/passkey/opcoes", {}),
  entrarComPasskey: (desafio_id: string, resposta: unknown) =>
    chamar<{ token: string }>("POST", "/login/passkey/verificar", { desafio_id, resposta }),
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
