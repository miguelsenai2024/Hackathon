// Seção "Testes" da landing: abas e um card por cenário, cada um com execução própria.
// Os testes rodam em simuladorPix.ts, num ambiente novo a cada execução, sem login, sem API e sem blockchain.
// Repetir um teste só substitui o resultado daquele card.
import { CASOS, type Caso } from "../casosTeste";
import { executarCenario, type Observado, type RespostaAviso } from "./simuladorPix";

type Estado =
  | { fase: "parado" }
  | { fase: "rodando"; execucao: number }
  | { fase: "pronto"; execucao: number; passou: boolean; obs: Observado }
  | { fase: "erro"; execucao: number; mensagem: string };

const ESTADO_FINAL: Record<string, string> = {
  EMISSAO_CONFIRMADA: "cotas emitidas e confirmadas",
  COBRANCA_CRIADA: "Pix continua aguardando um pagamento verdadeiro",
  VALOR_DIVERGENTE: "valor divergente: nenhuma cota, dinheiro devolvido",
  VENCIDA: "pago depois do vencimento: nenhuma cota, dinheiro devolvido",
  EMISSAO_FALHOU: "emissão recusada",
  PAGAMENTO_CONFIRMADO: "pago, emissão ainda na fila",
};

/** código da resposta do servidor → [singular, plural, motivo] */
const RESPOSTA: Record<string, [string, string, string]> = {
  ACEITO: ["aceito", "aceitos", "assinatura, horário, valor e prazo conferem"],
  REPETIDO: ["reconhecido como repetido", "reconhecidos como repetidos", "aquele aviso já tinha sido processado"],
  IGNORADO_PAGAMENTO_CONFIRMADO: ["ignorado", "ignorados", "a cobrança já estava paga"],
  ASSINATURA_INVALIDA: ["recusado", "recusados", "a assinatura não confere com a do banco"],
  REPLAY_OU_RELOGIO: ["recusado", "recusados", "o horário do aviso está fora da janela de 5 minutos"],
  VALOR_DIVERGENTE: ["recusado", "recusados", "o valor pago é diferente do combinado"],
  VENCIDA: ["recusado", "recusados", "o pagamento foi feito depois do vencimento"],
};

const ESPERADO: Record<Caso["cenario"], { respostas: string[]; devolucao: number | null; custodia: number }> = {
  normal: { respostas: ["200:ACEITO"], devolucao: null, custodia: 1000 },
  duplicado: { respostas: ["200:ACEITO", "200:REPETIDO"], devolucao: null, custodia: 1000 },
  rajada: { respostas: ["200:ACEITO", ...Array<string>(9).fill("200:IGNORADO_PAGAMENTO_CONFIRMADO")], devolucao: null, custodia: 1000 },
  assinatura_falsa: { respostas: ["401:ASSINATURA_INVALIDA"], devolucao: null, custodia: 0 },
  replay: { respostas: ["401:REPLAY_OU_RELOGIO"], devolucao: null, custodia: 0 },
  valor_errado: { respostas: ["200:VALOR_DIVERGENTE"], devolucao: 900, custodia: 0 },
  vencida: { respostas: ["200:VENCIDA"], devolucao: 1000, custodia: 0 },
};

function confereResultado(caso: Caso, obs: Observado) {
  const esperado = ESPERADO[caso.cenario];
  const respostas = obs.respostas.map(({ http, resultado }) => `${http}:${resultado}`).sort();
  return obs.emissoesNoContrato === caso.emissoes
    && obs.estado === caso.estadoFinal
    && obs.devolucaoCentavos === esperado.devolucao
    && obs.custodiaCentavos === esperado.custodia
    && respostas.length === esperado.respostas.length
    && respostas.every((r, i) => r === esperado.respostas[i]);
}

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const duracao = (ms: number) =>
  ms < 1 ? "menos de 1 ms" : ms < 1000 ? `${ms} ms` : (ms / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " s";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const juntar = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

function agrupar(respostas: RespostaAviso[]) {
  const m = new Map<string, number>();
  for (const r of respostas) m.set(r.resultado, (m.get(r.resultado) ?? 0) + 1);
  return [...m];
}

/** Explicação do resultado, montada só com o que a execução observou. */
function explicar(caso: Caso, obs: Observado, passou: boolean) {
  const grupos = agrupar(obs.respostas);
  let avisos: string;
  if (obs.respostas.length === 1) {
    const [cod] = grupos[0];
    const t = RESPOSTA[cod];
    avisos = t ? `1 aviso enviado, ${t[0]} porque ${t[2]}.` : `1 aviso enviado, resposta ${cod}.`;
  } else {
    const partes = grupos.map(([cod, n]) => {
      const t = RESPOSTA[cod];
      return t ? `${n} ${n === 1 ? t[0] : t[1]} (${t[2]})` : `${n}× ${cod}`;
    });
    avisos = `${obs.respostas.length} avisos enviados: ${juntar(partes)}.`;
  }
  const efeito =
    obs.emissoesNoContrato === 0
      ? "Nenhuma cota foi emitida no contrato."
      : `O contrato registrou ${plural(obs.emissoesNoContrato, "emissão", "emissões")} para este Pix.`;
  const devolucao = obs.devolucaoCentavos !== null ? ` Devolução de ${brl(obs.devolucaoCentavos)} registrada na custódia.` : "";
  const base = `${avisos} ${efeito}${devolucao}`;
  if (passou) return base;
  return `${base} Era esperado: ${caso.esperado.toLowerCase()} (estado ${caso.estadoFinal}). As respostas do banco, as emissões, a devolução e a custódia simulada precisam bater com o cenário.`;
}

// ---------------------------------------------------------------- DOM

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function linhaDado(rotulo: string, valor: string, mono?: string) {
  const li = el("li");
  li.append(el("span", "tcard__dado-rotulo", rotulo));
  const v = el("span", "tcard__dado-valor", valor);
  if (mono) v.append(el("code", "tcard__codigo", mono));
  li.append(v);
  return li;
}

function montarCard(caso: Caso, indice: number) {
  const art = el("article", "tcard");
  art.dataset.cenario = caso.cenario;
  art.setAttribute("aria-labelledby", `tcard-titulo-${caso.cenario}`);

  const topo = el("div", "tcard__topo");
  topo.append(el("span", "tcard__n", String(indice + 1).padStart(2, "0")));
  const status = el("span", "tcard__status");
  status.setAttribute("role", "status");
  topo.append(status);
  art.append(topo);

  const h3 = el("h3", "tcard__titulo", caso.titulo);
  h3.id = `tcard-titulo-${caso.cenario}`;
  art.append(h3);

  const blocos = el("dl", "tcard__blocos");
  blocos.append(el("dt", undefined, "O que é testado"), el("dd", undefined, `${caso.oQueFaz} ${caso.situacao}`));
  blocos.append(el("dt", undefined, "O que deve acontecer"), el("dd", "tcard__esperado", caso.esperado + "."));
  art.append(blocos);

  const botao = el("button", "btn btn--primary tcard__botao", "Executar teste");
  botao.type = "button";
  art.append(botao);

  const resultado = el("div", "tcard__resultado");
  resultado.setAttribute("aria-live", "polite");
  art.append(resultado);

  return { art, status, botao, resultado };
}

function iniciarCards() {
  const lista = document.getElementById("testes-lista");
  if (!lista) return;
  const estados = new Map<string, Estado>();
  const execucoes = new Map<string, number>();

  for (const [i, caso] of CASOS.entries()) {
    const card = montarCard(caso, i);
    lista.append(card.art);

    const pintar = () => {
      const st = estados.get(caso.cenario) ?? { fase: "parado" };
      card.art.dataset.fase = st.fase === "pronto" ? (st.passou ? "passou" : "falhou") : st.fase;
      card.botao.disabled = st.fase === "rodando";
      card.botao.textContent = st.fase === "rodando" ? "Executando…" : st.fase === "parado" ? "Executar teste" : "Repetir este teste";
      card.status.textContent =
        st.fase === "parado" ? "Não executado" :
        st.fase === "rodando" ? "Executando" :
        st.fase === "erro" ? "Não concluiu" :
        st.passou ? "Passou" : "Falhou";

      card.resultado.replaceChildren();
      if (st.fase === "parado") return;
      if (st.fase === "rodando") {
        card.resultado.append(el("p", "tcard__nota", `Execução nº ${st.execucao}: criando um Pix fictício e enviando os avisos do banco…`));
        return;
      }
      card.resultado.append(el("p", "tcard__subtitulo", "Resultado observado"));
      if (st.fase === "erro") {
        card.resultado.append(el("p", "tcard__motivo", st.mensagem));
        return;
      }
      const o = st.obs;
      const dados = el("ul", "tcard__dados");
      dados.append(
        linhaDado("Avisos do banco", `${plural(o.avisosEnviados, "enviado", "enviados")} · ${plural(o.avisosAceitos, "aceito", "aceitos")}`),
      );
      dados.append(linhaDado("Cotas emitidas", `${plural(o.emissoesNoContrato, "emissão", "emissões")} no contrato`));
      dados.append(linhaDado("Estado final", ESTADO_FINAL[o.estado] ?? o.estado, o.estado));
      dados.append(linhaDado("Devolução", o.devolucaoCentavos === null ? "nenhuma" : brl(o.devolucaoCentavos)));
      card.resultado.append(dados);
      const motivo = el("p", "tcard__motivo");
      motivo.append(el("strong", undefined, st.passou ? "Por que passou: " : "Por que falhou: "), explicar(caso, o, st.passou));
      card.resultado.append(motivo);
      card.resultado.append(
        el("p", "tcard__meta", `Execução nº ${st.execucao} · ${duracao(o.ms)} · Pix fictício ${o.txid.slice(0, 8)}…`),
      );
    };

    card.botao.addEventListener("click", async () => {
      const execucao = (execucoes.get(caso.cenario) ?? 0) + 1;
      execucoes.set(caso.cenario, execucao);
      estados.set(caso.cenario, { fase: "rodando", execucao });
      pintar();
      try {
        const [obs] = await Promise.all([executarCenario(caso.cenario), new Promise((r) => setTimeout(r, 450))]);
        const passou = confereResultado(caso, obs);
        estados.set(caso.cenario, { fase: "pronto", execucao, passou, obs });
      } catch (e) {
        estados.set(caso.cenario, {
          fase: "erro",
          execucao,
          mensagem: e instanceof Error ? e.message : "O teste não conseguiu terminar neste navegador.",
        });
      }
      pintar();
    });
    pintar();
  }
}

function iniciarAbas() {
  const abas = [...document.querySelectorAll<HTMLButtonElement>(".testes__aba")];
  const ir = (alvo: HTMLButtonElement, foco = false) => {
    for (const a of abas) {
      const ativa = a === alvo;
      a.setAttribute("aria-selected", String(ativa));
      a.tabIndex = ativa ? 0 : -1;
      const painel = document.getElementById(a.getAttribute("aria-controls")!);
      if (painel) painel.hidden = !ativa;
    }
    if (foco) alvo.focus();
  };
  abas.forEach((a, i) => {
    a.addEventListener("click", () => ir(a));
    a.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      ir(abas[(i + d + abas.length) % abas.length], true);
    });
  });
  // o botão "Ver testes individuais" e links para #testes-cenarios precisam da primeira aba aberta
  document.addEventListener("click", (e) => {
    const link = (e.target as Element).closest?.('a[href="#testes-cenarios"]');
    if (link && abas[0]) ir(abas[0]);
  }, true);
}

iniciarAbas();
iniciarCards();
