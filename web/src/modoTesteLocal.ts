import type { Carteira, Cenario, Cobranca, LinhaDoTempo, Movimento, Resgate, Transparencia } from "./api";
import { ErroApi } from "./api";

export const TOKEN_TESTE_LOCAL = "__DEMO_LOCAL__";
/** Rótulo honesto: nada desta demo vai para a Base Sepolia. */
export const REDE_LOCAL = "simulação no navegador (sem blockchain)";

const CHAVE_STORAGE = "glina_modo_teste_local_v1";
const VALOR_COTA = 1000; // R$ 10,00
const LIMITE_INV = 1_000_000; // R$ 10.000
const LIMITE_RES = 500_000; // R$ 5.000

type EstadoLocal = {
  email: string;
  cotas: number;
  usadoInvHoje: number;
  usadoResHoje: number;
  historico: Movimento[];
  cobrancas: Record<string, Cobranca>;
  linhas: Record<string, LinhaDoTempo>;
  resgates: Record<string, Resgate>;
  entradasCentavos: number;
  saidasCentavos: number;
  cotasEmitidas: number;
  cotasResgatadas: number;
};

function hexAleatorio(bytes: number) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function criarEstadoInicial(): EstadoLocal {
  const agora = Date.now();
  const itens = [
    { sufixo: "01", cotas: 5, diasAtras: 5 },
    { sufixo: "02", cotas: 10, diasAtras: 3 },
    { sufixo: "03", cotas: 3, diasAtras: 1 },
  ];

  const historico: Movimento[] = [];
  const cobrancas: Record<string, Cobranca> = {};
  const linhas: Record<string, LinhaDoTempo> = {};
  let totalCotas = 0;
  let totalCentavos = 0;

  for (const item of itens) {
    const txid = `pix_demo_visitante_${item.sufixo}`;
    const valor = item.cotas * VALOR_COTA;
    const iniciadoMs = agora - item.diasAtras * 24 * 60 * 60 * 1000;
    const confirmadoMs = iniciadoMs + 4_200;
    const txHash = null; // demo local: não existe transação na rede, então não inventamos hash
    totalCotas += item.cotas;
    totalCentavos += valor;

    historico.push({
      id: txid,
      tipo: "INVESTIMENTO",
      cotas: item.cotas,
      valor_centavos: valor,
      estado: "EMISSAO_CONFIRMADA",
      quando: new Date(iniciadoMs).toISOString(),
      tx_hash: txHash,
    });

    cobrancas[txid] = {
      txid,
      estado: "EMISSAO_CONFIRMADA",
      mensagem: "Pronto! Suas cotas já estão na sua conta.",
      devolucao: null,
      etapa: 4,
      concluida: true,
      falha: false,
      valor_centavos: valor,
      cotas: item.cotas,
      vence_em: new Date(iniciadoMs + 600_000).toISOString(),
      iniciado_em: new Date(iniciadoMs).toISOString(),
      confirmado_em: new Date(confirmadoMs).toISOString(),
      duracao_ms: 4200,
      pix_copia_e_cola: `00020126360014br.gov.bcb.pix0114${txid}5204000053039865802BR5910GLINA DEMO6009SAO PAULO6304ABCD`,
      recibo: {
        id_pagamento: txid,
        valor_centavos: valor,
        cotas: item.cotas,
        estado: "EMISSAO_CONFIRMADA",
        rede: REDE_LOCAL,
        tx_hash: txHash,
        comprovante_url: null,
      },
    };

    linhas[txid] = {
      estado: "EMISSAO_CONFIRMADA",
      resumo: {
        avisos_de_pagamento_recebidos: 1,
        avisos_aceitos: 1,
        avisos_ignorados_ou_repetidos: 0,
        emissoes_enviadas: 1,
        emissoes_confirmadas: 1,
      },
      eventos: [
        { evento: "COBRANCA_CRIADA", ms_desde_o_inicio: 0 },
        { evento: "WEBHOOK_ACEITO", ms_desde_o_inicio: 1200 },
        { evento: "EMISSAO_ENVIADA", ms_desde_o_inicio: 1600, tx_hash: txHash },
        { evento: "EMISSAO_CONFIRMADA", ms_desde_o_inicio: 4200, tx_hash: txHash },
      ],
    };
  }

  historico.sort((a, b) => new Date(b.quando).getTime() - new Date(a.quando).getTime());

  return {
    email: "visitante@glina.demo",
    cotas: totalCotas,
    usadoInvHoje: 0,
    usadoResHoje: 0,
    historico,
    cobrancas,
    linhas,
    resgates: {},
    entradasCentavos: totalCentavos,
    saidasCentavos: 0,
    cotasEmitidas: totalCotas,
    cotasResgatadas: 0,
  };
}

let cache: EstadoLocal | null = null;

function carregar(): EstadoLocal {
  if (cache) return cache;
  try {
    const salvo = sessionStorage.getItem(CHAVE_STORAGE);
    if (salvo) {
      cache = JSON.parse(salvo) as EstadoLocal;
      return cache;
    }
  } catch {
    /* ignora storage indisponível */
  }
  cache = criarEstadoInicial();
  salvar(cache);
  return cache;
}

function salvar(estado: EstadoLocal) {
  cache = estado;
  try {
    sessionStorage.setItem(CHAVE_STORAGE, JSON.stringify(estado));
  } catch {
    /* ignora storage indisponível */
  }
}

function brl(centavos: number) {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const modoTesteLocal = {
  iniciar(): { token: string; novo: boolean } {
    carregar();
    return { token: TOKEN_TESTE_LOCAL, novo: false };
  },

  carteira(): Carteira {
    const e = carregar();
    const resDisponivel = Math.min(e.cotas, Math.floor(Math.max(0, LIMITE_RES - e.usadoResHoje) / VALOR_COTA));
    return {
      email: e.email,
      cotas: e.cotas,
      cotas_disponiveis_para_resgate: resDisponivel,
      valor_centavos: e.cotas * VALOR_COTA,
      valor_cota_centavos: VALOR_COTA,
      limites_hoje: {
        investimento: {
          limite_centavos: LIMITE_INV,
          usado_centavos: e.usadoInvHoje,
          disponivel_centavos: Math.max(0, LIMITE_INV - e.usadoInvHoje),
        },
        resgate: {
          limite_centavos: LIMITE_RES,
          usado_centavos: e.usadoResHoje,
          disponivel_centavos: Math.max(0, LIMITE_RES - e.usadoResHoje),
        },
      },
      historico: [...e.historico].sort((a, b) => new Date(b.quando).getTime() - new Date(a.quando).getTime()),
    };
  },

  transparencia(): Transparencia {
    const e = carregar();
    return {
      em: new Date().toISOString(),
      rede: REDE_LOCAL,
      contrato: null,
      valor_cota_centavos: VALOR_COTA,
      registro: {
        cotas_emitidas: e.cotasEmitidas,
        cotas_resgatadas: e.cotasResgatadas,
        cotas_em_circulacao: e.cotas,
        cotas_em_resgate: 0,
        investidores: 1,
      },
      custodia: {
        saldo_centavos: e.entradasCentavos - e.saidasCentavos,
        entradas_centavos: e.entradasCentavos,
        saidas_centavos: e.saidasCentavos,
        resgates_a_pagar_centavos: 0,
        aviso: "Demo simulada no navegador: o servidor não respondeu. Saldo e cotas são fictícios e nada foi lido da rede.",
      },
    };
  },

  criarCobranca(valor_centavos: number): Cobranca {
    const e = carregar();
    if (!Number.isInteger(valor_centavos) || valor_centavos < VALOR_COTA || valor_centavos % VALOR_COTA !== 0) {
      throw new ErroApi(400, "VALOR_INVALIDO", `Escolha um valor múltiplo de ${brl(VALOR_COTA)}.`);
    }
    if (e.usadoInvHoje + valor_centavos > LIMITE_INV) {
      const resta = Math.max(0, LIMITE_INV - e.usadoInvHoje);
      throw new ErroApi(400, "LIMITE_DIARIO", `Limite diário atingido. Hoje ainda dá para investir ${brl(resta)}.`);
    }
    const txid = `pix_teste_${hexAleatorio(6)}`;
    const cotas = Math.floor(valor_centavos / VALOR_COTA);
    const agora = Date.now();
    const cob: Cobranca = {
      txid,
      estado: "COBRANCA_CRIADA",
      mensagem: "Aguardando o pagamento do Pix.",
      devolucao: null,
      etapa: 1,
      concluida: false,
      falha: false,
      valor_centavos,
      cotas,
      vence_em: new Date(agora + 600_000).toISOString(),
      iniciado_em: new Date(agora).toISOString(),
      confirmado_em: null,
      duracao_ms: null,
      pix_copia_e_cola: `00020126360014br.gov.bcb.pix0114${txid}5204000053039865802BR5910GLINA DEMO6009SAO PAULO6304ABCD`,
      recibo: null,
    };
    e.cobrancas[txid] = cob;
    e.linhas[txid] = {
      estado: "COBRANCA_CRIADA",
      resumo: {
        avisos_de_pagamento_recebidos: 0,
        avisos_aceitos: 0,
        avisos_ignorados_ou_repetidos: 0,
        emissoes_enviadas: 0,
        emissoes_confirmadas: 0,
      },
      eventos: [{ evento: "COBRANCA_CRIADA", ms_desde_o_inicio: 0 }],
    };
    salvar(e);
    return cob;
  },

  cobranca(txid: string): Cobranca {
    const e = carregar();
    const cob = e.cobrancas[txid];
    if (!cob) throw new ErroApi(404, "NAO_ENCONTRADA", "Cobrança não encontrada.");
    return cob;
  },

  linhaDoTempoCobranca(txid: string): LinhaDoTempo {
    const e = carregar();
    const linha = e.linhas[txid];
    if (!linha) throw new ErroApi(404, "NAO_ENCONTRADA", "Cobrança não encontrada.");
    return linha;
  },

  pagarDemo(txid: string, cenario: Cenario) {
    const e = carregar();
    const cob = e.cobrancas[txid];
    if (!cob) throw new ErroApi(404, "NAO_ENCONTRADA", "Cobrança não encontrada.");
    const linha = e.linhas[txid];
    const t0 = new Date(cob.iniciado_em).getTime();
    const ms = () => Math.max(10, Date.now() - t0);

    if (cenario === "assinatura_falsa") {
      linha.eventos.push({ evento: "WEBHOOK_REJEITADO", ms_desde_o_inicio: ms(), motivo: "ASSINATURA_INVALIDA" });
      salvar(e);
      return { cenario, respostas: [{ http: 401, resultado: "ASSINATURA_INVALIDA" }] };
    }

    if (cenario === "replay") {
      linha.eventos.push({ evento: "WEBHOOK_REJEITADO", ms_desde_o_inicio: ms(), motivo: "REPLAY_TIMESTAMP" });
      salvar(e);
      return { cenario, respostas: [{ http: 401, resultado: "REPLAY_TIMESTAMP" }] };
    }

    if (cenario === "valor_errado") {
      const pago = Math.max(100, cob.valor_centavos - 100);
      cob.estado = "VALOR_DIVERGENTE";
      cob.falha = true;
      cob.mensagem = `Valor diferente do combinado (${brl(pago)}). O dinheiro foi devolvido.`;
      cob.devolucao = {
        valor_centavos: pago,
        motivo: "VALOR_DIVERGENTE",
        estado: "DEVOLVIDA_SIMULADA",
        aviso: "Devolução simulada registrada.",
      };
      linha.estado = cob.estado;
      linha.resumo.avisos_de_pagamento_recebidos += 1;
      linha.resumo.avisos_ignorados_ou_repetidos += 1;
      linha.eventos.push({ evento: "VALOR_DIVERGENTE", ms_desde_o_inicio: ms() });
      salvar(e);
      return { cenario, respostas: [{ http: 200, resultado: "VALOR_DIVERGENTE" }] };
    }

    if (cenario === "vencida") {
      cob.estado = "VENCIDA";
      cob.falha = true;
      cob.mensagem = "Pix pago depois do vencimento. O dinheiro foi devolvido.";
      cob.devolucao = {
        valor_centavos: cob.valor_centavos,
        motivo: "PAGO_APOS_VENCIMENTO",
        estado: "DEVOLVIDA_SIMULADA",
        aviso: "Devolução simulada registrada.",
      };
      linha.estado = cob.estado;
      linha.resumo.avisos_de_pagamento_recebidos += 1;
      linha.resumo.avisos_ignorados_ou_repetidos += 1;
      linha.eventos.push({ evento: "VENCIDA", ms_desde_o_inicio: ms() });
      salvar(e);
      return { cenario, respostas: [{ http: 200, resultado: "VENCIDA" }] };
    }

    // normal, duplicado, rajada → 1 emissão confirmada
    const totalEnvios = cenario === "rajada" ? 10 : cenario === "duplicado" ? 2 : 1;
    const txHash = null; // demo local: não existe transação na rede, então não inventamos hash
    const confirmadoEm = new Date().toISOString();
    const duracao = Math.max(600, ms());

    cob.estado = "EMISSAO_CONFIRMADA";
    cob.mensagem = "Pronto! Suas cotas já estão na sua conta.";
    cob.etapa = 4;
    cob.concluida = true;
    cob.confirmado_em = confirmadoEm;
    cob.duracao_ms = duracao;
    cob.recibo = {
      id_pagamento: cob.txid,
      valor_centavos: cob.valor_centavos,
      cotas: cob.cotas,
      estado: "EMISSAO_CONFIRMADA",
      rede: REDE_LOCAL,
      tx_hash: txHash,
      comprovante_url: null,
    };

    e.cotas += cob.cotas;
    e.cotasEmitidas += cob.cotas;
    e.usadoInvHoje += cob.valor_centavos;
    e.entradasCentavos += cob.valor_centavos;
    e.historico.unshift({
      id: cob.txid,
      tipo: "INVESTIMENTO",
      cotas: cob.cotas,
      valor_centavos: cob.valor_centavos,
      estado: "EMISSAO_CONFIRMADA",
      quando: cob.iniciado_em,
      tx_hash: txHash,
    });

    linha.estado = "EMISSAO_CONFIRMADA";
    linha.resumo.avisos_de_pagamento_recebidos = totalEnvios;
    linha.resumo.avisos_aceitos = 1;
    linha.resumo.avisos_ignorados_ou_repetidos = totalEnvios - 1;
    linha.resumo.emissoes_enviadas = 1;
    linha.resumo.emissoes_confirmadas = 1;
    linha.eventos.push(
      { evento: "WEBHOOK_ACEITO", ms_desde_o_inicio: Math.max(50, duracao - 300) },
      { evento: "EMISSAO_ENVIADA", ms_desde_o_inicio: Math.max(100, duracao - 150), tx_hash: txHash },
      { evento: "EMISSAO_CONFIRMADA", ms_desde_o_inicio: duracao, tx_hash: txHash },
    );

    salvar(e);

    const respostas = [
      { http: 200, resultado: "ACEITO" },
      ...Array.from({ length: totalEnvios - 1 }, () => ({ http: 200, resultado: "DUPLICADO" })),
    ];
    return { cenario, respostas };
  },

  pedirResgate(cotas: number): Resgate {
    const e = carregar();
    if (!Number.isInteger(cotas) || cotas < 1) {
      throw new ErroApi(400, "QUANTIDADE_INVALIDA", "Escolha quantas cotas inteiras você quer resgatar.");
    }
    if (cotas > e.cotas) {
      throw new ErroApi(400, "SALDO_INSUFICIENTE", `Você pode resgatar até ${e.cotas} cotas.`);
    }
    const valor = cotas * VALOR_COTA;
    if (e.usadoResHoje + valor > LIMITE_RES) {
      const resta = Math.max(0, LIMITE_RES - e.usadoResHoje);
      throw new ErroApi(400, "LIMITE_DIARIO", `Limite diário de resgate atingido. Restam ${brl(resta)} hoje.`);
    }
    const id = crypto.randomUUID ? crypto.randomUUID() : `res_${hexAleatorio(12)}`;
    const prazo = new Date(Date.now() + 600_000).toISOString();
    const res: Resgate = {
      id,
      estado: "AGUARDANDO_CONFIRMACAO",
      mensagem: "Confira os dados e confirme para concluir o resgate.",
      mensagem_para_assinar: `Autorizo o resgate de ${cotas} ${cotas === 1 ? "cota" : "cotas"} do Fundo Glina Demo, no valor de ${brl(valor)}, a ser depositado via Pix na conta de ${e.email}. Pedido ${id.slice(0, 8)}.`,
      cotas,
      valor_centavos: valor,
      prazo,
      concluido: false,
      falha: false,
      pagamento: null,
      recibo: null,
    };
    e.resgates[id] = res;
    salvar(e);
    return res;
  },

  confirmarResgate(id: string): Resgate {
    const e = carregar();
    const res = e.resgates[id];
    if (!res) throw new ErroApi(404, "NAO_ENCONTRADO", "Pedido de resgate não encontrado.");
    if (res.concluido) return res;
    if (res.cotas > e.cotas) {
      throw new ErroApi(400, "SALDO_INSUFICIENTE", "Saldo insuficiente para concluir o resgate.");
    }

    const txHash = null; // demo local: não existe transação na rede, então não inventamos hash
    e.cotas -= res.cotas;
    e.cotasResgatadas += res.cotas;
    e.usadoResHoje += res.valor_centavos;
    e.saidasCentavos += res.valor_centavos;

    res.estado = "CONFIRMADO";
    res.concluido = true;
    res.mensagem = `Resgate confirmado! ${brl(res.valor_centavos)} liberados via Pix (simulado).`;
    res.pagamento = {
      estado: "PAGA_SIMULADA",
      valor_centavos: res.valor_centavos,
      aviso: "Pagamento simulado no navegador. Nenhuma conferência na rede foi feita.",
      verificacoes: [
        { regra: "Autorização em português", ok: true, detalhe: "Lida e confirmada na tela (sem assinatura na rede)" },
        { regra: "Saldo de cotas", ok: true, detalhe: `${res.cotas} ${res.cotas === 1 ? "cota baixada" : "cotas baixadas"} do saldo simulado` },
        { regra: "Saldo em custódia", ok: true, detalhe: "Custódia simulada no navegador" },
      ],
    };
    res.recibo = {
      id_resgate: res.id,
      cotas: res.cotas,
      valor_centavos: res.valor_centavos,
      rede: REDE_LOCAL,
      tx_hash: txHash,
      comprovante_url: null,
      aviso: "Comprovante simulado: não há transação na blockchain para conferir.",
    };

    e.historico.unshift({
      id: res.id,
      tipo: "RESGATE",
      cotas: res.cotas,
      valor_centavos: res.valor_centavos,
      estado: "CONFIRMADO",
      quando: new Date().toISOString(),
      tx_hash: txHash,
    });

    salvar(e);
    return res;
  },

  resgate(id: string): Resgate {
    const e = carregar();
    const res = e.resgates[id];
    if (!res) throw new ErroApi(404, "NAO_ENCONTRADO", "Pedido de resgate não encontrado.");
    return res;
  },
};
