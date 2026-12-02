import { type CSSProperties, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, type Cobranca, ErroApi, type LinhaDoTempo } from "../api";
import { brl, cotasTxt, encurtar, segundos } from "../formato";
import { jornada, useJornada } from "../jornada";
import { usarRepeticao } from "../usarRepeticao";
import { Aviso } from "../componentes/Aviso";
import { Detalhes, Linha } from "../componentes/Detalhes";
import { Comprovante } from "../componentes/Comprovante";
import { SucessoCompra } from "../componentes/SucessoCompra";
import { ilha } from "../componentes/BarraStatus";

const CHIPS_REAIS = [10, 50, 100, 500];
const ETAPAS_NOMES = ["Pix gerado", "Pagamento recebido", "Registrando suas cotas", "Cotas na sua conta"];
/** Quanto tempo a tela de sucesso fica no ar antes de descer sozinha. */
const SUCESSO_MS = 2800;
/** Duração da descida da folha de sucesso (igual à animação no CSS). */
const SUCESSO_SAIDA_MS = 520;

function fmtNum(v: number) {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Vencimento({ vence }: { vence: string }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((new Date(vence).getTime() - agora) / 1000));
  return (
    <p className="expire">
      Este Pix vence em <b>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</b>
    </p>
  );
}

function EtapasPix({ atual, falhou, pagou }: { atual: number; falhou: boolean; pagou: boolean }) {
  const pct = falhou ? Math.max(0, (atual - 1) / 3) : atual >= 4 ? 1 : (atual - 1) / 3;
  return (
    <div className="steps" style={{ "--p": pct } as CSSProperties} aria-label="Andamento">
      <span className="fill" />
      {ETAPAS_NOMES.map((nome, i) => {
        const n = i + 1;
        const done = !falhou && (n < atual || (n === 4 && atual === 4));
        const fail = falhou && n === atual;
        const active = !done && !fail && n === atual;
        const busy = active && (pagou || atual > 1);
        const cls = fail ? "fail" : done ? "done" : active ? `active${busy ? " busy" : ""}` : "";
        return (
          <div key={nome} className={`step ${cls}`} aria-current={active ? "step" : undefined}>
            <i>
              {done ? (
                <svg width="14" height="14" viewBox="0 0 24 24">
                  <path className="check-path" style={{ strokeWidth: 3.4 }} pathLength={1} d="M5.5 12.5l4.2 4.2 8.8-9.2" />
                </svg>
              ) : fail ? (
                "!"
              ) : (
                n
              )}
            </i>
            <span>{nome}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Investir({
  valorCotaCentavos = 1000,
  cotasIniciais = 10,
  aoFechar,
  aoConcluir,
}: {
  valorCotaCentavos?: number;
  cotasIniciais?: number;
  aoFechar: () => void;
  aoConcluir: () => void;
}) {
  const [centavosDigitados, setCentavosDigitados] = useState(Math.max(1, cotasIniciais) * valorCotaCentavos);
  const [cob, setCob] = useState<Cobranca | null>(null);
  const [qrSrc, setQrSrc] = useState<string>();
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [pagou, setPagou] = useState(false);

  const cotas = Math.floor(centavosDigitados / valorCotaCentavos);
  const totalRealCentavos = cotas * valorCotaCentavos;
  const terminou = !!cob && (cob.concluida || cob.falha);
  const concluido = !!cob?.concluida && !!cob.recibo;
  // oculto → aberto (folha de sucesso no ar) → fechando (descendo) → feito (só o recibo)
  const [sucesso, setSucesso] = useState<"oculto" | "aberto" | "fechando" | "feito">("oculto");
  const mostrarRecibo = concluido && (sucesso === "fechando" || sucesso === "feito");

  // O cronômetro vive na Dynamic Island enquanto houver um Pix em andamento ou o recibo na tela.
  const temCob = !!cob;
  useEffect(() => {
    ilha.mostrar(temCob);
  }, [temCob]);
  useEffect(() => () => ilha.mostrar(false), []);

  useEffect(() => {
    if (concluido && sucesso === "oculto") setSucesso("aberto");
    else if (!concluido && sucesso !== "oculto") setSucesso("oculto");
  }, [concluido, sucesso]);

  useEffect(() => {
    if (sucesso !== "aberto" && sucesso !== "fechando") return;
    const t = setTimeout(
      () => setSucesso(sucesso === "aberto" ? "fechando" : "feito"),
      sucesso === "aberto" ? SUCESSO_MS : SUCESSO_SAIDA_MS,
    );
    return () => clearTimeout(t);
  }, [sucesso]);

  usarRepeticao(
    async () => {
      const c = await api.cobranca(cob!.txid);
      setCob(c);
      if (c.concluida) jornada.parar();
    },
    !!cob && !terminou,
    700,
  );

  useEffect(() => {
    if (!cob?.pix_copia_e_cola) {
      setQrSrc(undefined);
      return;
    }
    QRCode.toDataURL(cob.pix_copia_e_cola, { margin: 1, width: 320, color: { dark: "#0c0c0c", light: "#ffffff" } })
      .then(setQrSrc)
      .catch(() => setQrSrc(undefined));
  }, [cob?.pix_copia_e_cola]);

  const gerarPix = async () => {
    if (cotas <= 0 || ocupado) return;
    jornada.garantirInicio();
    setErro("");
    setOcupado(true);
    try {
      const criada = await api.criarCobranca(totalRealCentavos);
      setCob(criada);
      setPagou(false);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível gerar o Pix.");
    } finally {
      setOcupado(false);
    }
  };

  const pagarDemo = async () => {
    if (!cob || ocupado) return;
    setErro("");
    setOcupado(true);
    try {
      await api.pagarDemo(cob.txid, "normal");
      setPagou(true);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível simular o pagamento.");
    } finally {
      setOcupado(false);
    }
  };

  const copiarPix = async () => {
    if (!cob) return;
    try {
      await navigator.clipboard.writeText(cob.pix_copia_e_cola);
    } catch {
      /* clipboard bloqueado */
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1800);
  };

  const voltar = () => {
    if (cob?.concluida) return;
    if (cob) {
      setCob(null);
      setPagou(false);
      setErro("");
    } else {
      aoFechar();
    }
  };

  const flowClass = `flow open${cob ? " pix" : ""}${concluido ? " done" : ""}`;

  return (
    <section className={flowClass} aria-label="Investir">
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

      {/* Etapa 1: Valor / Cotas */}
      <div className="inv">
        <p className="inv-title">Investir · Fundo Glina Demo</p>
        <div className="inv-body">
          <label className="inv-label" htmlFor="amtInput">
            Valor
          </label>
          <div className="amt-row">
            <div className="amt-wrap">
              <div className={`amt-display ${centavosDigitados === 0 ? "zero" : ""}`}>
                <span className="sym">R$</span>
                <span className="num">{fmtNum(centavosDigitados / 100)}</span>
                <i className="amt-caret" />
              </div>
              <input
                className="amt-input"
                id="amtInput"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label="Valor do investimento"
                value={centavosDigitados ? String(centavosDigitados) : ""}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 8);
                  setCentavosDigitados(Number(digits || 0));
                  setErro("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && cotas > 0) void gerarPix();
                }}
              />
            </div>
            <span className="brl-badge">BRL</span>
          </div>

          <div className="qchips">
            {CHIPS_REAIS.map((reais) => {
              const c = reais * 100;
              return (
                <button
                  key={reais}
                  className={`qchip ${centavosDigitados === c ? "on" : ""}`}
                  type="button"
                  onClick={() => {
                    setCentavosDigitados(c);
                    setErro("");
                  }}
                >
                  R$ {reais}
                </button>
              );
            })}
          </div>

          <div className="quota">
            <div>
              <small>{brl(valorCotaCentavos)} por cota</small>
              <strong>
                {cotas} <em>{cotas === 1 ? "cota" : "cotas"}</em>
              </strong>
              <small>
                Fundo Glina Demo
              </small>
            </div>
            <div className="stepper">
              <button
                type="button"
                aria-label="Uma cota a menos"
                disabled={cotas === 0}
                onClick={() => setCentavosDigitados(Math.max(0, cotas - 1) * valorCotaCentavos)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M5 12h14" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Uma cota a mais"
                disabled={cotas >= 1000}
                onClick={() => setCentavosDigitados(Math.min(1000, cotas + 1) * valorCotaCentavos)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
          </div>

          {erro && !cob && <Aviso tipo="erro">{erro}</Aviso>}
        </div>

        <div className="inv-foot">
          <button className="go" type="button" disabled={cotas === 0 || ocupado} onClick={gerarPix}>
            {ocupado ? "Gerando Pix…" : "Continuar"}
            {!ocupado && (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 6 6 6-6 6" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Etapa 2 e 3: Folha branca de pagamento Pix e Confirmação */}
      <div className="paysheet">
        {cob && mostrarRecibo ? (
          <ReciboConfirmado cob={cob} aoConcluir={aoConcluir} />
        ) : cob ? (
          <div className="pix-view">
            <h2>
              {cob.falha
                ? "Não foi dessa vez"
                : concluido
                  ? "Pagamento confirmado"
                  : pagou
                    ? "Confirmando pagamento"
                    : "Pague com Pix"}
            </h2>
            <EtapasPix atual={cob.etapa ?? 1} falhou={cob.falha} pagou={pagou} />

            {cob.falha ? (
              <div style={{ width: "100%", marginTop: 18 }}>
                <Aviso tipo="erro">{cob.mensagem}</Aviso>
                {cob.devolucao && (
                  <Aviso tipo="info">
                    Devolvemos {brl(cob.devolucao.valor_centavos)} para você. {cob.devolucao.aviso}
                  </Aviso>
                )}
                <button
                  className="btn btn-primary"
                  type="button"
                  style={{ marginTop: 18 }}
                  onClick={() => {
                    setCob(null);
                    setPagou(false);
                    setErro("");
                  }}
                >
                  Gerar um novo Pix
                </button>
              </div>
            ) : (cob.etapa ?? 1) === 1 && !pagou ? (
              <>
                <div className="pix-amt">{brl(cob.valor_centavos)}</div>
                <p className="pix-cap">{cotasTxt(cob.cotas)} do Fundo Glina Demo</p>
                <div className="qr">
                  {qrSrc ? <img src={qrSrc} alt="QR Code do Pix de demonstração" /> : <span className="spinner-lg" />}
                </div>
                <button className={`copy-btn ${copiado ? "ok" : ""}`} type="button" onClick={copiarPix}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="11" height="11" rx="2.5" />
                    <path d="M5 15V6a2 2 0 0 1 2-2h8" />
                  </svg>
                  <span>{copiado ? "Código copiado" : "Copiar código Pix"}</span>
                </button>
                <Vencimento vence={cob.vence_em} />
                {erro && <Aviso tipo="erro">{erro}</Aviso>}
                <button className="btn btn-primary" type="button" onClick={pagarDemo} disabled={ocupado}>
                  {ocupado && <span className="spin" />}
                  <span>{ocupado ? "Confirmando com o banco…" : "Pagar no app do banco (demo)"}</span>
                </button>
                <p className="pix-note">
                  Na demonstração, este botão faz o papel do seu banco e avisa quando o Pix foi pago.
                </p>
              </>
            ) : concluido ? null : (
              <div className="wait-box">
                <span className="spinner-lg" aria-hidden="true" />
                <p>{cob.mensagem}</p>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {cob?.recibo && concluido && (sucesso === "aberto" || sucesso === "fechando") && (
        <SucessoCompra
          fechando={sucesso === "fechando"}
          duracaoMs={SUCESSO_MS}
          cotas={cob.recibo.cotas}
          aoContinuar={() => setSucesso((s) => (s === "aberto" ? "fechando" : s))}
        />
      )}
    </section>
  );
}

function ReciboConfirmado({ cob, aoConcluir }: { cob: Cobranca; aoConcluir: () => void }) {
  const { inicio, fim } = useJornada();
  const [linha, setLinha] = useState<LinhaDoTempo | null>(null);
  const [posOk, setPosOk] = useState(false);
  const [cardGone, setCardGone] = useState(false);
  const r = cob.recibo!;
  const total = inicio && fim ? fim - inicio : null;

  useEffect(() => {
    api.linhaDoTempoCobranca(cob.txid).then(setLinha).catch(() => {});
    const t1 = setTimeout(() => setPosOk(true), 950);
    const t2 = setTimeout(() => setCardGone(true), 2300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [cob.txid]);

  return (
    <div className="ok-view">
      <div className="pos-scene" aria-hidden="true">
        <div className="pos-lift">
          <div className="pos">
            <i className="pos-ground" />
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} className="pos-layer" style={{ transform: `translateZ(${-(i + 1) * 1.6}px)` }} />
            ))}
            <div className="pos-top" />
            <div className="pos-printer" />
            <div className={`pos-screen ${posOk ? "ok" : ""}`}>
              <svg width="54" height="40" viewBox="0 0 54 40">
                <path pathLength={1} d="M9 21l11 11 25-24" />
              </svg>
            </div>
            <div className="pos-keys">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} className={i === 11 ? "g" : i === 8 ? "d" : ""} />
              ))}
            </div>
            <div className="paper" />
            <i className={`card-shadow ${cardGone ? "gone" : ""}`} />
            <div className={`pcard ${cardGone ? "gone" : ""}`}>
              <span className="chip" />
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17" />
              </svg>
              <small>•••• 4021</small>
              <b>PONTE</b>
            </div>
          </div>
        </div>
      </div>

      <h2 className="ok-title fade-up">Investimento confirmado</h2>
      <p className="sub fade-up" style={{ animationDelay: "80ms" }}>
        Suas {cotasTxt(r.cotas)} do Fundo Glina Demo já estão na sua conta.
      </p>

      <div className="ok-card fade-up" style={{ animationDelay: "140ms" }}>
        <Linha rotulo="Pago via Pix">{brl(r.valor_centavos)}</Linha>
        <Linha rotulo="Quantidade">{cotasTxt(r.cotas)}</Linha>
        {total !== null && <Linha rotulo="Jornada completa">{segundos(total)}</Linha>}
        {cob.duracao_ms !== null && <Linha rotulo="Do Pix à cota">{segundos(cob.duracao_ms)}</Linha>}
        <Linha rotulo="Pagamento">{encurtar(r.id_pagamento, 10, 6)}</Linha>
      </div>

      {r.tx_hash && r.rede === "base-sepolia" && (
        <Comprovante
          txid={r.id_pagamento}
          txHash={r.tx_hash}
          cotas={r.cotas}
          valorCentavos={r.valor_centavos}
          tempoMs={cob.duracao_ms}
        />
      )}

      <Detalhes>
        <Linha rotulo="Rede de teste">{r.rede}</Linha>
        <Linha rotulo="Estado">{r.estado}</Linha>
        {r.tx_hash && (
          <Linha rotulo="Registro (hash)" mono>
            {r.comprovante_url ? (
              <a href={r.comprovante_url} target="_blank" rel="noreferrer">
                {encurtar(r.tx_hash)}
              </a>
            ) : (
              encurtar(r.tx_hash)
            )}
          </Linha>
        )}
        <Linha rotulo="ID completo" mono>
          {encurtar(r.id_pagamento, 12, 8)}
        </Linha>
        {linha && (
          <>
            <p style={{ marginTop: 8, fontSize: 12, fontWeight: 600 }}>Linha do tempo</p>
            <ol className="eventos-lista">
              {linha.eventos.map((e, i) => (
                <li key={i}>
                  <span className="mono">+{segundos(e.ms_desde_o_inicio)}</span> {e.evento}
                  {typeof e.resultado === "string" ? ` · ${e.resultado}` : ""}
                </li>
              ))}
            </ol>
            <p style={{ fontSize: 11.5, color: "var(--muted)" }}>
              Avisos recebidos: {linha.resumo.avisos_de_pagamento_recebidos} · emissões confirmadas:{" "}
              {linha.resumo.emissoes_confirmadas}
            </p>
          </>
        )}
      </Detalhes>

      <button className="btn btn-primary" type="button" onClick={aoConcluir}>
        Concluir
      </button>
    </div>
  );
}
