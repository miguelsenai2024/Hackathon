import { useEffect, useState } from "react";
import { api, type Carteira, ErroApi, type Resgate } from "../api";
import { brl, cotasTxt, encurtar } from "../formato";
import { usarRepeticao } from "../usarRepeticao";
import { Aviso } from "../componentes/Aviso";
import { Detalhes, Linha } from "../componentes/Detalhes";

function fmtNum(v: number) {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Resgate em dois passos (mesma lógica do backend):
 * 1) escolhe quantas cotas -> POST /resgates
 * 2) lê a mensagem em português e autoriza -> POST /resgates/:id/confirmar
 * Nada é queimado antes da confirmação.
 */
export function Resgatar({
  carteiraInicial,
  cotasIniciais = 1,
  aoFechar,
  aoConcluir,
}: {
  carteiraInicial: Carteira | null;
  cotasIniciais?: number;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const [cart, setCart] = useState<Carteira | null>(carteiraInicial);
  const [cotas, setCotas] = useState(() => {
    const disp = carteiraInicial?.cotas_disponiveis_para_resgate ?? cotasIniciais;
    return Math.min(Math.max(1, cotasIniciais), Math.max(1, disp));
  });
  const [res, setRes] = useState<Resgate | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api
      .carteira()
      .then((c) => {
        setCart(c);
        setCotas((atual) => Math.min(Math.max(1, atual), Math.max(1, c.cotas_disponiveis_para_resgate)));
      })
      .catch(() => {
        if (!carteiraInicial) setErro("Não foi possível carregar sua conta.");
      });
  }, [carteiraInicial]);

  const aguardando =
    !!res &&
    res.estado !== "AGUARDANDO_CONFIRMACAO" &&
    !res.falha &&
    (!res.concluido || res.pagamento?.estado === "EM_VERIFICACAO");

  usarRepeticao(async () => setRes(await api.resgate(res!.id)), aguardando, 900);

  const acao = async (fn: () => Promise<Resgate>) => {
    setErro("");
    setOcupado(true);
    try {
      setRes(await fn());
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não deu certo. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  const max = cart?.cotas_disponiveis_para_resgate ?? 0;
  const valorCota = cart?.valor_cota_centavos ?? 1000;
  const pago = res?.pagamento?.estado === "PAGA_SIMULADA";
  const finalizado = !!res && (res.falha || (res.concluido && res.pagamento?.estado !== "EM_VERIFICACAO"));

  const atalhos = Array.from(
    new Set(
      [
        { rotulo: "1 cota", n: 1 },
        { rotulo: "Metade", n: Math.max(1, Math.floor(max / 2)) },
        { rotulo: "Tudo", n: max },
      ]
        .filter((x) => x.n >= 1 && x.n <= max)
        .map((x) => `${x.n}:${x.rotulo}`),
    ),
  )
    .map((s) => {
      const [n, rotulo] = s.split(":");
      return { n: Number(n), rotulo };
    })
    .filter((v, idx, arr) => arr.findIndex((a) => a.n === v.n) === idx);

  const voltar = () => {
    if (finalizado) {
      aoConcluir();
      return;
    }
    if (res && res.estado === "AGUARDANDO_CONFIRMACAO") {
      setRes(null);
      setErro("");
      return;
    }
    aoFechar();
  };

  return (
    <section className={`flow open${res ? " pix" : ""}${finalizado ? " done" : ""}`} aria-label="Resgatar">
      <button className="round-btn flow-back" type="button" aria-label="Voltar" onClick={voltar}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>

      {/* Passo 0: Escolher quantidade de cotas */}
      <div className="inv" key="quantidade">
        <p className="inv-title">Resgatar · Fundo Glina Demo</p>
        <div className="inv-body">
          <span className="inv-label">Valor do resgate</span>
          <p className="inv-sub">
            Você pode resgatar até <strong style={{ color: "#fff" }}>{cotasTxt(max)}</strong> agora. O dinheiro cai via Pix na sua conta.
          </p>

          <div className="amt-row" style={{ marginTop: 18 }}>
            <div className={`amt-display ${max === 0 ? "zero" : ""}`}>
              <span className="sym">R$</span>
              <span className="num">{fmtNum((max === 0 ? 0 : cotas * valorCota) / 100)}</span>
            </div>
            <span className="brl-badge">PIX</span>
          </div>

          {max > 0 && atalhos.length > 0 && (
            <div className="qchips">
              {atalhos.map((a) => (
                <button
                  key={a.n}
                  type="button"
                  className={`qchip ${cotas === a.n ? "on" : ""}`}
                  onClick={() => setCotas(a.n)}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>
          )}

          {max > 0 && (
            <div className="quota">
              <div>
                <small>{brl(valorCota)} por cota</small>
                <strong>
                  {cotas} <em>{cotas === 1 ? "cota" : "cotas"}</em>
                </strong>
                <small>Disponível: {cotasTxt(max)}</small>
              </div>
              <div className="stepper">
                <button
                  type="button"
                  aria-label="Menos uma cota"
                  disabled={cotas <= 1}
                  onClick={() => setCotas((c) => Math.max(1, c - 1))}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M5 12h14" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Mais uma cota"
                  disabled={cotas >= max}
                  onClick={() => setCotas((c) => Math.min(max, c + 1))}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {erro && !res && <Aviso tipo="erro">{erro}</Aviso>}
        </div>

        <div className="inv-foot">
          <button
            className="go"
            type="button"
            disabled={ocupado || max === 0 || !cart}
            onClick={() => acao(() => api.pedirResgate(cotas))}
          >
            {ocupado ? "Preparando…" : "Continuar"}
            {!ocupado && (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 6 6 6-6 6" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Passo 1 e 2: Autorização e Resultado na folha branca */}
      <div className="paysheet">
        {res && res.estado === "AGUARDANDO_CONFIRMACAO" ? (
          <div className="pix-view" key="autorizar">
            <h2>Leia antes de autorizar</h2>
            <p className="sub" style={{ textAlign: "left", width: "100%" }}>
              Esta é exatamente a mensagem que será assinada em seu nome:
            </p>
            <blockquote className="mensagem-assinar">{res.mensagem_para_assinar}</blockquote>
            <p className="pix-note" style={{ width: "100%", textAlign: "left" }}>
              Válida até {new Date(res.prazo).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Nada
              acontece se você não confirmar.
            </p>
            {erro && <Aviso tipo="erro">{erro}</Aviso>}
            <button
              className="btn btn-primary"
              type="button"
              style={{ marginTop: 22 }}
              onClick={() => acao(() => api.confirmarResgate(res.id))}
              disabled={ocupado}
            >
              {ocupado ? "Assinando…" : `Li e autorizo resgatar ${brl(res.valor_centavos)}`}
            </button>
            <button className="btn-ghost-link" type="button" style={{ marginTop: 8 }} onClick={aoFechar}>
              Cancelar
            </button>
          </div>
        ) : res ? (
          <div className="ok-view" key="resultado">
            {res.falha ? (
              <>
                <div className="badge-wrap" style={{ marginTop: 10 }}>
                  <div className="badge warn">
                    <span style={{ fontSize: 28, fontWeight: 800, color: "#0c0c0c" }}>!</span>
                  </div>
                </div>
                <h2 style={{ marginTop: 18 }}>Resgate não concluído</h2>
                <Aviso tipo="erro">{res.mensagem}</Aviso>
              </>
            ) : !res.concluido || res.pagamento?.estado === "EM_VERIFICACAO" ? (
              <div className="wait-box" style={{ marginTop: 40 }}>
                <span className="spinner-lg" aria-hidden="true" />
                <p>{res.mensagem}</p>
              </div>
            ) : (
              <>
                <div className="badge-wrap" style={{ marginTop: 12 }}>
                  <i className="halo h2" />
                  <i className="halo h1" />
                  <div className={`badge ${pago ? "" : "warn"}`}>
                    {pago ? (
                      <svg width="30" height="30" viewBox="0 0 24 24">
                        <path className="check-path" pathLength={1} d="M5.5 12.5l4.2 4.2 8.8-9.2" />
                      </svg>
                    ) : (
                      <span style={{ fontSize: 26, fontWeight: 800, color: "#0c0c0c" }}>!</span>
                    )}
                  </div>
                </div>
                <h2 style={{ marginTop: 20 }}>{pago ? "Resgate concluído" : "Pagamento em análise"}</h2>
                <div className="pix-amt" style={{ marginTop: 6 }}>
                  {brl(res.valor_centavos)}
                </div>
                <p className="sub">{res.mensagem}</p>
              </>
            )}

            {res.recibo && (
              <>
                <div className="ok-card">
                  <Linha rotulo="Cotas resgatadas">{cotasTxt(res.recibo.cotas)}</Linha>
                  <Linha rotulo="Valor">{brl(res.recibo.valor_centavos)}</Linha>
                  <Linha rotulo="Pedido">{encurtar(res.recibo.id_resgate, 8, 4)}</Linha>
                </div>
                <p className="pix-note">{res.recibo.aviso}</p>
                <Detalhes>
                  <Linha rotulo="Rede de teste">{res.recibo.rede}</Linha>
                  {res.recibo.tx_hash && (
                    <Linha rotulo="Registro (hash)" mono>
                      {res.recibo.comprovante_url ? (
                        <a href={res.recibo.comprovante_url} target="_blank" rel="noreferrer">
                          {encurtar(res.recibo.tx_hash)}
                        </a>
                      ) : (
                        encurtar(res.recibo.tx_hash)
                      )}
                    </Linha>
                  )}
                  {res.pagamento && res.pagamento.verificacoes.length > 0 && (
                    <>
                      <p style={{ marginTop: 10, fontSize: 12, fontWeight: 600 }}>Conferência antes de liberar o dinheiro</p>
                      <ul className="verificacoes">
                        {res.pagamento.verificacoes.map((v) => (
                          <li key={v.regra} className={v.ok ? "ok" : "falha"}>
                            <span aria-hidden="true">{v.ok ? "✓" : "✗"}</span>
                            <span>
                              <strong>{v.regra}</strong>
                              <span style={{ display: "block", color: "var(--muted)", fontSize: 11.5 }}>{v.detalhe}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </Detalhes>
              </>
            )}

            <button className="btn btn-primary" type="button" onClick={aoConcluir}>
              Concluir
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
