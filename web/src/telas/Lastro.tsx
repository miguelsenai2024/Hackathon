import { useCallback, useEffect, useState } from "react";
import { api, emModoLocal, type Transparencia } from "../api";
import { cotasNaRede, linkContrato, REDE } from "../rede";
import { brl, cotasTxt } from "../formato";
import { usarRepeticao } from "../usarRepeticao";
import { Aviso } from "../componentes/Aviso";

export function Lastro({ voltar }: { voltar: () => void }) {
  const [t, setT] = useState<Transparencia | null>(null);
  const [naRede, setNaRede] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [lidoEm, setLidoEm] = useState<Date | null>(null);

  const ler = useCallback(async () => {
    try {
      const [tr, rede] = await Promise.all([api.transparencia(), cotasNaRede()]);
      setT(tr);
      setNaRede(rede);
      setLidoEm(new Date());
      setErro("");
    } catch {
      setErro("Não conseguimos ler uma das fontes agora. Tentando de novo…");
    }
  }, []);

  useEffect(() => {
    void ler();
  }, [ler]);
  usarRepeticao(ler, true, 10_000);

  const renderConteudo = () => {
    if (!t || naRede === null) {
      return (
        <div className="sp-card">
          {erro ? (
            <Aviso tipo="erro">{erro}</Aviso>
          ) : (
            <div className="wait-box">
              <span className="spinner-lg" aria-hidden="true" />
              <span>Consultando rede e custódia…</span>
            </div>
          )}
        </div>
      );
    }

    if (emModoLocal()) {
      // demo simulada: a custódia é fictícia, comparar com o contrato real daria uma "divergência" falsa
      return (
        <div className="sp-card">
          <p className="sp-kicker">Prova de lastro</p>
          <h2>Indisponível na demo simulada</h2>
          <Aviso tipo="atencao">
            A prova de lastro compara as cotas do contrato com a custódia registrada no servidor. Nesta demo simulada o
            servidor não respondeu e a custódia existe só no seu navegador, então não há o que comparar.
          </Aviso>
          <p style={{ marginTop: 12, fontSize: 12 }}>
            Leitura direta da {REDE.nome}: o contrato tem hoje {cotasTxt(naRede)} emitidas por todos os testes.{" "}
            <a href={linkContrato()} target="_blank" rel="noreferrer" style={{ color: "var(--neon-ink)", fontWeight: 600 }}>
              Ver contrato
            </a>
            .
          </p>
        </div>
      );
    }

    const cota = t.valor_cota_centavos;
    const precisa = naRede * cota;
    const guardado = t.custodia.saldo_centavos - t.custodia.resgates_a_pagar_centavos;
    const difCotas = naRede - t.registro.cotas_em_circulacao;
    const difDinheiro = guardado - precisa;
    const emResgate = t.registro.cotas_em_resgate;
    const redeBate = difCotas === 0 || (difCotas < 0 && -difCotas <= emResgate);
    const lastroOk = redeBate && difDinheiro >= 0;
    const outraRede = t.rede !== "base-sepolia";

    return (
      <>
        <div className="sp-card">
          <p className="sp-kicker">Prova de lastro ao vivo</p>
          <h2>Cada cota tem dinheiro por trás?</h2>
          <p>
            Conferimos ao vivo, a cada 10 segundos, duas fontes independentes: as cotas que existem na rede e o dinheiro
            guardado na conta de custódia.
          </p>

          {outraRede && (
            <Aviso tipo="atencao">
              O servidor está em uma rede local ({t.rede}). A leitura direta abaixo é da {REDE.nome} e pode divergir.
            </Aviso>
          )}

          <div className={`veredito ${lastroOk ? "ok" : "falha"}`} role="status">
            <span aria-hidden="true">{lastroOk ? "✓" : "!"}</span>
            <div>
              <strong>{lastroOk ? "Lastro conferido" : "Divergência encontrada"}</strong>
              <span>
                {lastroOk
                  ? `As ${cotasTxt(naRede)} da rede estão cobertas por ${brl(guardado)} na custódia.`
                  : !redeBate
                    ? `A rede tem ${cotasTxt(Math.abs(difCotas))} ${difCotas > 0 ? "a mais" : "a menos"} do que o nosso registro.`
                    : `Faltam ${brl(-difDinheiro)} na custódia para cobrir todas as cotas.`}
              </span>
            </div>
          </div>
        </div>

        <div className="sp-card">
          <div className="conta-lastro">
            <div>
              <span>Cotas na rede</span>
              <strong>{naRede.toLocaleString("pt-BR")}</strong>
              <em>direto do contrato</em>
            </div>
            <div className="operador">×</div>
            <div>
              <span>Cota</span>
              <strong>{brl(cota)}</strong>
            </div>
            <div className="operador">=</div>
            <div>
              <span>Precisa existir</span>
              <strong>{brl(precisa)}</strong>
            </div>
          </div>

          <div className="ok-card" style={{ marginTop: 0 }}>
            <div className="linha">
              <span>Dinheiro na custódia</span>
              <span>{brl(t.custodia.saldo_centavos)}</span>
            </div>
            {t.custodia.resgates_a_pagar_centavos > 0 && (
              <div className="linha">
                <span>Resgates sendo pagos</span>
                <span>− {brl(t.custodia.resgates_a_pagar_centavos)}</span>
              </div>
            )}
            <div className="linha">
              <span>Cotas no registro</span>
              <span className={redeBate ? "" : "texto-erro"}>{t.registro.cotas_em_circulacao.toLocaleString("pt-BR")}</span>
            </div>
            <div className="linha">
              <span>Sobra (ou falta)</span>
              <span className={difDinheiro < 0 ? "texto-erro" : ""}>{brl(difDinheiro)}</span>
            </div>
            <div className="linha">
              <span>Investidores</span>
              <span>{t.registro.investidores}</span>
            </div>
          </div>

          <p style={{ marginTop: 12, fontSize: 12 }}>
            {t.custodia.aviso} Total lido pelo seu navegador em {REDE.rpc.replace(/^https?:\/\//, "")}
            {lidoEm ? `, às ${lidoEm.toLocaleTimeString("pt-BR")}` : ""}.{" "}
            <a href={linkContrato()} target="_blank" rel="noreferrer" style={{ color: "var(--neon-ink)", fontWeight: 600 }}>
              Ver contrato
            </a>
            .
          </p>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
        </div>
      </>
    );
  };

  return (
    <section className="subpage" aria-label="Transparência">
      <header className="subpage-top">
        <button className="round-btn" type="button" aria-label="Voltar" onClick={voltar}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1>Transparência</h1>
      </header>

      <div className="subpage-sheet">{renderConteudo()}</div>
    </section>
  );
}
