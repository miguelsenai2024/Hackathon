import { useState } from "react";
import { api, type Cenario, type Cobranca, ErroApi, type LinhaDoTempo } from "../api";
import { segundos } from "../formato";
import { Aviso } from "../componentes/Aviso";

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
  const contagem = new Map<string, number>();
  for (const r of pag.respostas) {
    const k = r.resultado ?? `HTTP ${r.http}`;
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  const respostas = [...contagem].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  const enviados = pag.respostas.length;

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

export function Bastidores({ voltar }: { voltar: () => void }) {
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
    <section className="subpage" aria-label="Bastidores">
      <header className="subpage-top">
        <button className="round-btn" type="button" aria-label="Voltar" onClick={voltar}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1>Bastidores</h1>
      </header>

      <div className="subpage-sheet">
        <div className="sp-card">
          <p className="sp-kicker">Testes de segurança ao vivo</p>
          <h2>E se o banco se comportar mal?</h2>
          <p>
            Cada teste cria um Pix de R$ 10 e simula um problema. Uma regra vale para todos:{" "}
            <strong>nenhuma falha vira sucesso silencioso</strong>, e o mesmo pagamento nunca gera cotas duas vezes.
          </p>
          <button className="btn btn-primary" type="button" style={{ marginTop: 14 }} onClick={rodarTodos} disabled={todos}>
            {todos ? "Rodando os testes…" : "Rodar todos os testes"}
          </button>
          {feitos.length > 0 && (
            <Aviso tipo={aprovados.length === feitos.length ? "ok" : "erro"}>
              {aprovados.length} de {feitos.length} testes com o resultado esperado.
            </Aviso>
          )}
        </div>

        {CASOS.map((caso) => {
          const r = res[caso.cenario];
          return (
            <div
              key={caso.cenario}
              className={`sp-card ${r?.passou === true ? "passou" : r?.passou === false ? "falhou" : ""}`}
            >
              <div className="caso-cabeca">
                <div>
                  <h3>{caso.titulo}</h3>
                  <p style={{ marginTop: 3 }}>{caso.oQueFaz}</p>
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => rodar(caso)}
                  disabled={r?.rodando || todos}
                >
                  {r?.rodando ? "…" : "Testar"}
                </button>
              </div>
              <p style={{ marginTop: 8 }}>
                <strong>Esperado:</strong> {caso.esperado}
              </p>
              {r?.erro && <Aviso tipo="erro">{r.erro}</Aviso>}
              {r?.linha && r.cob && (
                <div className="caso-resultado">
                  <p style={{ color: "var(--ink)", fontWeight: 600 }}>
                    {r.passou ? "✓ Resultado esperado" : "✗ Resultado diferente do esperado"} · {segundos(r.ms!)}
                  </p>
                  <ul className="numeros">
                    <li>
                      <strong>{r.enviados}</strong>
                      <span>{r.enviados === 1 ? "aviso" : "avisos"}</span>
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
                  <p>
                    <strong>O que a pessoa vê:</strong> {r.cob.mensagem}
                  </p>
                  <p className="mono" style={{ fontSize: 11, marginTop: 6 }}>
                    respostas: {r.respostas!.join(", ")} · estado: {r.cob.estado}
                  </p>
                </div>
              )}
            </div>
          );
        })}

        <div className="sp-card">
          <h2>E se a rede cair no meio?</h2>
          <p>
            Pix e registro das cotas não acontecem numa única operação. Por isso o servidor grava o pedido de emissão
            junto com a confirmação do pagamento e anota o registro <em>antes</em> de enviá-lo. Se algo cair no meio,
            ele confere o que já foi feito antes de tentar de novo.
          </p>
        </div>
      </div>
    </section>
  );
}
