import { useState } from "react";
import { ErroApi } from "../api";
import { segundos } from "../formato";
import { Aviso } from "../componentes/Aviso";
import { CASOS, type Caso, type Resultado, rodarCaso } from "../testes";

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
