import { useState } from "react";
import { api, type Cenario, type Cobranca, ErroApi, type LinhaDoTempo } from "../api";
import { segundos } from "../formato";
import { Aviso } from "../componentes/Aviso";
import type { Ir } from "../App";

/**
 * Bastidores: cada botão cria um Pix novo de R$ 10 e manda o "banco" (simulador) se comportar mal.
 * O resultado vem da própria API: estado final do Pix + linha do tempo (avisos recebidos × emissões).
 */
type Caso = {
  cenario: Cenario;
  titulo: string;
  oQueFaz: string;
  esperado: string;
  emissoes: 0 | 1;
  estadoFinal: string;
};

const CASOS: Caso[] = [
  {
    cenario: "normal",
    titulo: "Pagamento comum",
    oQueFaz: "O banco avisa uma vez que o Pix foi pago.",
    esperado: "1 emissão de cota",
    emissoes: 1,
    estadoFinal: "EMISSAO_CONFIRMADA",
  },
  {
    cenario: "duplicado",
    titulo: "Aviso repetido",
    oQueFaz: "O banco manda o mesmo aviso duas vezes.",
    esperado: "Continua 1 emissão só",
    emissoes: 1,
    estadoFinal: "EMISSAO_CONFIRMADA",
  },
  {
    cenario: "rajada",
    titulo: "10 avisos ao mesmo tempo",
    oQueFaz: "Dez avisos diferentes do mesmo Pix chegam no mesmo instante.",
    esperado: "Continua 1 emissão só",
    emissoes: 1,
    estadoFinal: "EMISSAO_CONFIRMADA",
  },
  {
    cenario: "assinatura_falsa",
    titulo: "Aviso falso",
    oQueFaz: "Alguém finge ser o banco, com uma assinatura que não é a dele.",
    esperado: "Recusado, nenhuma cota",
    emissoes: 0,
    estadoFinal: "COBRANCA_CRIADA",
  },
  {
    cenario: "replay",
    titulo: "Aviso antigo reenviado",
    oQueFaz: "Um aviso verdadeiro, mas de 10 minutos atrás, é reenviado.",
    esperado: "Recusado, nenhuma cota",
    emissoes: 0,
    estadoFinal: "COBRANCA_CRIADA",
  },
  {
    cenario: "valor_errado",
    titulo: "Valor diferente",
    oQueFaz: "A pessoa paga R$ 1,00 a menos do que o combinado.",
    esperado: "Nenhuma cota e o dinheiro é devolvido",
    emissoes: 0,
    estadoFinal: "VALOR_DIVERGENTE",
  },
  {
    cenario: "vencida",
    titulo: "Pago depois do vencimento",
    oQueFaz: "O Pix é pago depois de vencer.",
    esperado: "Nenhuma cota e o dinheiro é devolvido",
    emissoes: 0,
    estadoFinal: "VENCIDA",
  },
];

type Resultado = {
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

async function rodarCaso(caso: Caso): Promise<Resultado> {
  const t0 = Date.now();
  const cob = await api.criarCobranca(1000);
  const pag = await api.pagarDemo(cob.txid, caso.cenario);
  // agrupa respostas iguais: "ACEITO ×1, IGNORADO_EMISSAO_ENVIADA ×9"
  const contagem = new Map<string, number>();
  for (const r of pag.respostas) {
    const k = r.resultado ?? `HTTP ${r.http}`;
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  const respostas = [...contagem].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  const enviados = pag.respostas.length;

  // espera o estado assentar: até a cota confirmar (casos com emissão) ou ~2 s (casos recusados)
  let atual = cob;
  const limite = Date.now() + (caso.emissoes ? 45_000 : 2_500);
  while (Date.now() < limite) {
    await esperar(600);
    atual = await api.cobranca(cob.txid);
    if (atual.concluida || atual.falha) break;
  }
  const linha = await api.linhaDoTempoCobranca(cob.txid);
  const passou = linha.resumo.emissoes_confirmadas === caso.emissoes && atual.estado === caso.estadoFinal;
  return { rodando: false, respostas, enviados, cob: atual, linha, ms: Date.now() - t0, passou };
}

export function Bastidores({ ir }: { ir: Ir }) {
  const [res, setRes] = useState<Record<string, Resultado>>({});
  const [todos, setTodos] = useState(false);

  const rodar = async (caso: Caso) => {
    setRes((r) => ({ ...r, [caso.cenario]: { rodando: true } }));
    try {
      const out = await rodarCaso(caso);
      setRes((r) => ({ ...r, [caso.cenario]: out }));
    } catch (e) {
      const erro = e instanceof ErroApi ? e.message : "Falhou ao rodar o teste.";
      setRes((r) => ({ ...r, [caso.cenario]: { rodando: false, erro } }));
    }
  };

  const rodarTodos = async () => {
    setTodos(true);
    for (const c of CASOS) await rodar(c);
    setTodos(false);
  };

  const feitos = CASOS.filter((c) => res[c.cenario]?.passou !== undefined);
  const aprovados = feitos.filter((c) => res[c.cenario]?.passou);

  return (
    <>
      <section className="cartao">
        <p className="sobretitulo">Bastidores</p>
        <h1>E se o banco se comportar mal?</h1>
        <p className="suave">
          Cada teste cria um Pix de R$ 10 e simula um problema. Uma regra vale para todos:{" "}
          <strong>nenhuma falha vira sucesso silencioso</strong>, e o mesmo pagamento nunca gera cotas duas vezes.
        </p>
        <button className="botao" onClick={rodarTodos} disabled={todos}>
          {todos ? "Rodando os testes…" : "Rodar todos os testes"}
        </button>
        {feitos.length > 0 && (
          <Aviso tipo={aprovados.length === feitos.length ? "ok" : "erro"}>
            {aprovados.length} de {feitos.length} testes com o resultado esperado.
          </Aviso>
        )}
      </section>

      {CASOS.map((caso) => {
        const r = res[caso.cenario];
        return (
          <section key={caso.cenario} className={`cartao caso ${r?.passou === true ? "passou" : r?.passou === false ? "falhou" : ""}`}>
            <div className="caso-cabeca">
              <div>
                <h2>{caso.titulo}</h2>
                <p className="suave pequeno">{caso.oQueFaz}</p>
              </div>
              <button className="botao pequeno secundario" onClick={() => rodar(caso)} disabled={r?.rodando || todos}>
                {r?.rodando ? "…" : "Testar"}
              </button>
            </div>
            <p className="pequeno">
              <span className="suave">Esperado:</span> {caso.esperado}
            </p>
            {r?.erro && <Aviso tipo="erro">{r.erro}</Aviso>}
            {r?.linha && r.cob && (
              <div className="caso-resultado">
                <p className="forte">
                  {r.passou ? "✓ Resultado esperado" : "✗ Resultado diferente do esperado"}
                  <span className="suave pequeno"> · {segundos(r.ms!)}</span>
                </p>
                <ul className="numeros">
                  <li>
                    <strong>{r.enviados}</strong>
                    <span>{r.enviados === 1 ? "aviso enviado" : "avisos enviados"}</span>
                  </li>
                  <li>
                    <strong>{r.linha.resumo.avisos_aceitos}</strong>
                    <span>aceitos</span>
                  </li>
                  <li>
                    <strong>{r.linha.resumo.emissoes_confirmadas}</strong>
                    <span>emissões</span>
                  </li>
                </ul>
                <p className="pequeno">
                  <span className="suave">O que a pessoa vê:</span> {r.cob.mensagem}
                </p>
                <p className="pequeno mono suave">
                  respostas do servidor: {r.respostas!.join(", ")} · estado: {r.cob.estado}
                </p>
              </div>
            )}
          </section>
        );
      })}

      <section className="cartao">
        <h2>E se a rede cair no meio?</h2>
        <p className="suave">
          Pix e registro das cotas não acontecem numa única operação. Por isso o servidor grava o pedido de emissão
          junto com a confirmação do pagamento e anota o registro <em>antes</em> de enviá-lo. Se algo cair no meio, ele
          confere o que já foi feito antes de tentar de novo. O pagamento fica garantido e a tela mostra
          “Está demorando um pouco mais que o normal”, nunca um sucesso falso.
        </p>
      </section>

      <button type="button" className="link centro bloco" onClick={() => ir("inicio")}>
        ← Voltar para minha conta
      </button>
    </>
  );
}
