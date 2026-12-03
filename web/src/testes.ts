// Cenários de teste ao vivo: usados pela tela Bastidores (dentro do app) e pela landing page (/sobre/).
// Cada teste tem 3 etapas, que a landing deixa a pessoa executar uma a uma:
//   1. gerarPix      → cria uma cobrança Pix de R$ 10 de verdade na API
//   2. simularBanco  → o simulador assina e envia o(s) aviso(s) de pagamento do jeito do cenário
//   3. conferir      → espera o processamento e compara estado final + emissões na rede com o esperado
import { api, type Cenario, type Cobranca, type LinhaDoTempo } from "./api";

/** Linha do "aviso do banco" mostrada na landing; `mudou` destaca o que o cenário altera. */
export type LinhaAviso = { campo: string; valor: string; mudou?: boolean };

export type Caso = {
  cenario: Cenario;
  titulo: string;
  oQueFaz: string;
  esperado: string;
  emissoes: 0 | 1;
  estadoFinal: string;
  /** Qual proteção do sistema este cenário exercita. */
  protecao: string;
  /** A situação do mundo real que o cenário reproduz. */
  situacao: string;
  /** Por que isso importa para quem investe. */
  porque: string;
  /** Texto do botão da etapa 2. */
  acaoBanco: string;
  /** Quantos avisos são enviados e como. */
  envio: string;
  /** O aviso, campo a campo (txid é preenchido com o Pix gerado). */
  aviso: (txid: string) => LinhaAviso[];
  /** O que o servidor faz ao receber, em ordem. */
  servidor: string[];
};

const avisoBase = (txid: string, o: Partial<Record<"id" | "valor" | "pago" | "ts" | "assinatura", string>> = {}): LinhaAviso[] => [
  { campo: "id", valor: o.id ?? "evt_… (único)", mudou: !!o.id },
  { campo: "txid", valor: txid },
  { campo: "valor_centavos", valor: o.valor ?? "1000", mudou: !!o.valor },
  { campo: "pago_em", valor: o.pago ?? "agora", mudou: !!o.pago },
  { campo: "X-Pix-Timestamp", valor: o.ts ?? "agora", mudou: !!o.ts },
  { campo: "X-Pix-Assinatura", valor: o.assinatura ?? "HMAC-SHA256(segredo do banco)", mudou: !!o.assinatura },
];

export const CASOS: Caso[] = [
  {
    cenario: "normal",
    titulo: "Pagamento comum",
    oQueFaz: "O banco avisa uma vez que o Pix foi pago.",
    esperado: "1 emissão de cota",
    emissoes: 1,
    estadoFinal: "EMISSAO_CONFIRMADA",
    protecao: "Caminho feliz: aviso assinado, conferido e transformado em cota na rede.",
    situacao: "A pessoa paga o Pix no app do banco. O banco avisa o Nexus, uma única vez, que o dinheiro chegou.",
    porque: "É a jornada real de quem investe. É a base para todos os outros cenários.",
    acaoBanco: "Enviar 1 aviso do banco",
    envio: "1 aviso autêntico: valor certo, dentro do prazo e assinado com o segredo do banco.",
    aviso: (txid) => avisoBase(txid),
    servidor: [
      "Confere a assinatura HMAC e se o horário do aviso é recente.",
      "Trava a cobrança no banco de dados e confere valor e vencimento.",
      "Numa única transação: marca como paga, cria a tarefa de emissão e lança a entrada na custódia.",
      "O worker envia a emissão ao contrato na Base Sepolia e espera a confirmação.",
    ],
  },
  {
    cenario: "duplicado",
    titulo: "Aviso repetido",
    oQueFaz: "O banco manda o mesmo aviso duas vezes.",
    esperado: "Continua 1 emissão só",
    emissoes: 1,
    estadoFinal: "EMISSAO_CONFIRMADA",
    protecao: "Idempotência: o id do evento já processado é reconhecido e ignorado.",
    situacao:
      "Quando o banco não recebe a confirmação a tempo (instabilidade, timeout), ele reenvia o mesmo aviso. É comportamento normal de webhooks.",
    porque: "Sem essa trava, um simples reenvio do banco daria cotas em dobro para quem pagou uma vez.",
    acaoBanco: "Enviar o mesmo aviso 2 vezes",
    envio: "O mesmo aviso, com o mesmo id de evento, enviado 2 vezes seguidas.",
    aviso: (txid) => avisoBase(txid, { id: "evt_X (o mesmo nas 2 vezes)" }),
    servidor: [
      "1º aviso: passa por todas as checagens e é ACEITO.",
      "2º aviso: o id do evento já está na tabela de avisos recebidos (chave primária).",
      "Resposta REPETIDO: nada muda na cobrança, na fila ou na custódia.",
    ],
  },
  {
    cenario: "rajada",
    titulo: "10 avisos ao mesmo tempo",
    oQueFaz: "Dez avisos diferentes do mesmo Pix chegam no mesmo instante.",
    esperado: "Continua 1 emissão só",
    emissoes: 1,
    estadoFinal: "EMISSAO_CONFIRMADA",
    protecao: "Concorrência: a cobrança é travada no banco e o contrato recusa o mesmo Pix duas vezes.",
    situacao:
      "Uma falha do lado do banco dispara vários avisos do mesmo Pix ao mesmo tempo, cada um com um id diferente. É o pior caso: eles chegam em paralelo.",
    porque: "Condição de corrida é onde sistemas financeiros costumam quebrar. Aqui há quatro camadas de proteção.",
    acaoBanco: "Disparar 10 avisos simultâneos",
    envio: "10 avisos com ids diferentes, todos do mesmo Pix, enviados em paralelo.",
    aviso: (txid) => avisoBase(txid, { id: "evt_1 … evt_10 (todos diferentes)" }),
    servidor: [
      "Cada aviso tenta travar a mesma cobrança (SELECT … FOR UPDATE), então eles entram em fila.",
      "O primeiro encontra a cobrança aberta: ACEITO.",
      "Os outros 9 já encontram a cobrança paga: IGNORADO_PAGAMENTO_CONFIRMADO.",
      "Reforço: a fila de emissão é única por Pix e o contrato recusa um pagamento já processado.",
    ],
  },
  {
    cenario: "assinatura_falsa",
    titulo: "Aviso falso",
    oQueFaz: "Alguém finge ser o banco, com uma assinatura que não é a dele.",
    esperado: "Recusado, nenhuma cota",
    emissoes: 0,
    estadoFinal: "COBRANCA_CRIADA",
    protecao: "Autenticidade: todo aviso precisa de assinatura HMAC válida do banco.",
    situacao: "Um golpista descobre o endereço que recebe os avisos e manda um dizendo que o Pix foi pago, sem ter pagado nada.",
    porque: "Sem essa checagem, qualquer pessoa poderia ganhar cotas sem pagar.",
    acaoBanco: "Enviar aviso com assinatura falsa",
    envio: "1 aviso com dados corretos, mas assinado com um segredo que não é o do banco.",
    aviso: (txid) => avisoBase(txid, { assinatura: "HMAC-SHA256(segredo do golpista)" }),
    servidor: [
      "Recalcula a assinatura do aviso com o segredo verdadeiro do banco.",
      "Não bate: responde 401 ASSINATURA_INVALIDA.",
      "O aviso vai para a tabela de rejeitados e não toca na cobrança nem no histórico da pessoa.",
    ],
  },
  {
    cenario: "replay",
    titulo: "Aviso antigo reenviado",
    oQueFaz: "Um aviso verdadeiro, mas de 10 minutos atrás, é reenviado.",
    esperado: "Recusado, nenhuma cota",
    emissoes: 0,
    estadoFinal: "COBRANCA_CRIADA",
    protecao: "Anti-replay: avisos fora da janela de tempo são descartados.",
    situacao: "Alguém intercepta um aviso verdadeiro do banco e tenta reenviá-lo mais tarde, esperando repetir o efeito.",
    porque: "Um aviso autêntico não pode virar uma chave reutilizável para gerar cotas.",
    acaoBanco: "Reenviar aviso de 10 minutos atrás",
    envio: "1 aviso com assinatura válida, mas com o carimbo de horário de 10 minutos atrás.",
    aviso: (txid) => avisoBase(txid, { ts: "agora − 600 s" }),
    servidor: [
      "A assinatura cobre o corpo e o horário: não dá para trocar o horário sem invalidar a assinatura.",
      "O horário está fora da tolerância de 5 minutos: responde 401 REPLAY_OU_RELOGIO.",
      "A cobrança continua aguardando o pagamento de verdade.",
    ],
  },
  {
    cenario: "valor_errado",
    titulo: "Valor diferente",
    oQueFaz: "A pessoa paga R$ 1,00 a menos do que o combinado.",
    esperado: "Nenhuma cota e o dinheiro é devolvido",
    emissoes: 0,
    estadoFinal: "VALOR_DIVERGENTE",
    protecao: "Conferência de valor: divergência vira devolução, nunca cota parcial.",
    situacao: "A pessoa digita o valor errado no app do banco e paga R$ 9,00 num Pix de R$ 10,00.",
    porque: "O Nexus nunca emite cota parcial e nunca fica com dinheiro sem dar nada em troca.",
    acaoBanco: "Enviar aviso de R$ 9,00",
    envio: "1 aviso autêntico, dentro do prazo, mas com valor_centavos = 900 (o combinado era 1000).",
    aviso: (txid) => avisoBase(txid, { valor: "900  (esperado 1000)" }),
    servidor: [
      "Confere o valor pago contra o valor da cobrança.",
      "Diferente: a cobrança vai para VALOR_DIVERGENTE e nenhuma cota é emitida.",
      "Na mesma transação, registra a devolução de R$ 9,00 e a entrada e saída na custódia.",
    ],
  },
  {
    cenario: "vencida",
    titulo: "Pago depois do vencimento",
    oQueFaz: "O Pix é pago depois de vencer.",
    esperado: "Nenhuma cota e o dinheiro é devolvido",
    emissoes: 0,
    estadoFinal: "VENCIDA",
    protecao: "Prazo: cobrança vencida não emite cota e o valor volta para quem pagou.",
    situacao: "A pessoa deixa o Pix aberto e só paga depois do prazo, quando o valor da cota já pode ter mudado.",
    porque: "Cota emitida fora do prazo poderia usar um preço velho. O certo é devolver e pedir um Pix novo.",
    acaoBanco: "Enviar aviso pago após o vencimento",
    envio: "1 aviso autêntico, com valor certo, mas com pago_em 1 segundo depois do vencimento do Pix.",
    aviso: (txid) => avisoBase(txid, { pago: "vencimento + 1 s" }),
    servidor: [
      "Compara o horário do pagamento (pago_em) com o vencimento da cobrança.",
      "Depois do prazo: a cobrança vira VENCIDA e nenhuma cota é emitida.",
      "Registra a devolução dos R$ 10,00 para a conta de onde o Pix saiu.",
    ],
  },
];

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
