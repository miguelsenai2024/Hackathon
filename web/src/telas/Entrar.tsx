import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { api, definirToken, ErroApi, TEMPO_MAXIMO_DEMO_MS } from "../api";
import { jornada } from "../jornada";
import { Aviso } from "../componentes/Aviso";
import { IlustracaoVerificado } from "../componentes/IlustracaoVerificado";

export type DesafioLogin = {
  id: string;
  email: string;
  aviso: string;
  demo?: string;
};

const ROW_X = [-132.5, -79.5, -26.5, 26.5, 79.5, 132.5];
const GRID_POS: [number, number, number][] = [
  [-74, -44, -4],
  [0, -48, 2],
  [74, -44, 4],
  [-72, 44, 3],
  [0, 48, -2],
  [72, 44, -3],
];
const SHRINK_POS: [number, number][] = [
  [-18, -14],
  [0, -14],
  [18, -14],
  [-18, 14],
  [0, 14],
  [18, 14],
];

function mascararEmail(email: string) {
  const [u = "", d = ""] = email.split("@");
  return `${u.slice(0, Math.min(2, u.length))}••••${u.length > 3 ? u.slice(-1) : ""}@${d}`;
}

function CheckIcon({ size = 24, strokeWidth = 3.4 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path className="check-path" style={{ strokeWidth }} pathLength={1} d="M5.5 12.5l4.2 4.2 8.8-9.2" />
    </svg>
  );
}

/* =====================================================================
   Panel 1: Onboarding
   ===================================================================== */
/** Conferências do modo demo já disparadas, por desafio. */
const pedidosDemo = new Map<string, ReturnType<typeof api.verificarCodigo>>();

export function PainelOnboarding({
  ativo,
  aoComecar,
  panelRef,
}: {
  ativo: boolean;
  aoComecar: () => void;
  panelRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="panel onboarding" ref={panelRef} aria-hidden={!ativo} {...(!ativo ? { inert: true } : {})}>
      <h1>A ponte para o seu primeiro investimento.</h1>
      <p>
        Adquira cotas de fundo com a velocidade de um Pix usando apenas seu e-mail. Resgate seu saldo quando quiser.
      </p>
      <button className="btn btn-primary" type="button" onClick={aoComecar}>
        Começar agora
      </button>
    </div>
  );
}

/* =====================================================================
   Panel 2: Login (e-mail + biometria com o mesmo código WebAuthn existente)
   ===================================================================== */
export function PainelLogin({
  ativo,
  aoEnviarCodigo,
  aoEntrarBiometria,
}: {
  ativo: boolean;
  aoEnviarCodigo: (d: DesafioLogin) => void;
  aoEntrarBiometria: () => void;
}) {
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState("");
  const [invalido, setInvalido] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const passkey = browserSupportsWebAuthn();

  const tentar = async (fn: () => Promise<void>) => {
    setErro("");
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      jornada.zerar();
      if ((e as Error).name === "NotAllowedError") {
        setErro(
          "Não encontramos biometria cadastrada para este site neste aparelho. Na primeira vez, entre com o e-mail; depois é só ativar na sua conta.",
        );
      } else {
        setErro(e instanceof ErroApi ? e.message : "Não deu certo. Tente de novo.");
      }
    } finally {
      setOcupado(false);
    }
  };

  const pedirCodigo = (ev: FormEvent) => {
    ev.preventDefault();
    const limpo = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpo)) {
      setInvalido(false);
      requestAnimationFrame(() => setInvalido(true));
      return;
    }
    setInvalido(false);
    jornada.iniciar();
    tentar(async () => {
      const r = await api.pedirCodigo(limpo);
      aoEnviarCodigo({
        id: r.desafio_id,
        email: limpo,
        aviso: r.mensagem,
        demo: r.codigo_demo,
      });
    });
  };

  const entrarComPasskey = () => {
    jornada.iniciar();
    tentar(async () => {
      const { desafio_id, opcoes } = await api.opcoesLoginPasskey();
      const resposta = await startAuthentication({ optionsJSON: opcoes });
      const r = await api.entrarComPasskey(desafio_id, resposta);
      definirToken(r.token);
      aoEntrarBiometria();
    });
  };

  const [esperandoDemo, setEsperandoDemo] = useState(false);
  const [demoLenta, setDemoLenta] = useState(false);

  const entrarSemConta = () => {
    jornada.iniciar();
    setEsperandoDemo(true);
    // depois de 3 s sem resposta, avisa que está esperando e o que acontece se o servidor não vier
    const lento = setTimeout(() => setDemoLenta(true), 3_000);
    tentar(async () => {
      try {
        const r = await api.entrarDemo();
        definirToken(r.token);
        aoEntrarBiometria();
      } finally {
        clearTimeout(lento);
        setEsperandoDemo(false);
        setDemoLenta(false);
      }
    });
  };

  return (
    <div className="panel login" aria-hidden={!ativo} {...(!ativo ? { inert: true } : {})}>
      <h2 style={{ "--i": 0 } as CSSProperties}>Entre na sua conta</h2>
      <p className="sub" style={{ "--i": 1 } as CSSProperties}>
        Dê o primeiro passo para acompanhar seus investimentos. Um código de 6 dígitos será enviado ao seu e-mail.
      </p>

      <form onSubmit={pedirCodigo} style={{ "--i": 2 } as CSSProperties} noValidate>
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <div className={`input ${invalido ? "invalid" : ""}`}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <path d="m4 7 8 6 8-6" />
            </svg>
            <input
              id="email"
              type="email"
              name="email"
              placeholder="Digite seu e-mail"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (invalido) setInvalido(false);
              }}
            />
          </div>
        </div>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="btn btn-primary" type="submit" disabled={ocupado}>
          {ocupado ? "Um instante…" : "Continuar"}
        </button>
      </form>

      <div className="divider" style={{ "--i": 3 } as CSSProperties}>
        Ou continue com
      </div>

      {passkey && (
        <button
          className="btn btn-bio"
          type="button"
          style={{ "--i": 4 } as CSSProperties}
          onClick={entrarComPasskey}
          disabled={ocupado}
        >
          <span className="bio-icon">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
              <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5c1.4 1.1 3.6 1.1 5 0" />
            </svg>
          </span>
          Entrar com biometria
        </button>
      )}

      <button
        className="btn btn-guest"
        type="button"
        style={{ "--i": 5 } as CSSProperties}
        onClick={entrarSemConta}
        disabled={ocupado}
        aria-busy={esperandoDemo}
      >
        {esperandoDemo ? "Conectando ao servidor…" : "Entrar sem conta"}
      </button>
      {demoLenta && (
        <p className="demo-espera" role="status" style={{ "--i": 6 } as CSSProperties}>
          O servidor está demorando. Se não responder em até {Math.round(TEMPO_MAXIMO_DEMO_MS / 1000)} segundos, abrimos
          uma demo simulada neste navegador, sem registro na blockchain.
        </p>
      )}
    </div>
  );
}

/* =====================================================================
   Panel 3: OTP de 6 dígitos com backend real + animação cinética
   ===================================================================== */
type OtpFase = "typing" | "scatter" | "ok" | "collapse" | "merged";

export function PainelOtp({
  desafio,
  ativo,
  aoAtualizarDesafio,
  aoVerificar,
}: {
  desafio: DesafioLogin | null;
  ativo: boolean;
  aoAtualizarDesafio: (d: DesafioLogin) => void;
  aoVerificar: () => void;
}) {
  const [codigo, setCodigo] = useState("");
  const [fase, setFase] = useState<OtpFase>("typing");
  const [erro, setErro] = useState("");
  const [reenviarSeg, setReenviarSeg] = useState(25);
  const [reenviando, setReenviando] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const runIdRef = useRef(0);

  // Reinicia estado quando chega um novo desafio
  useEffect(() => {
    if (!ativo || !desafio) return;
    const runId = ++runIdRef.current;
    setCodigo("");
    setFase("typing");
    setErro("");
    setReenviarSeg(25);

    const timers: ReturnType<typeof setTimeout>[] = [];
    const agendar = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        if (runIdRef.current === runId) fn();
      }, ms);
      timers.push(t);
    };

    if (desafio.demo && /^\d{6}$/.test(desafio.demo)) {
      // Modo demonstração: preenche os 6 dígitos reais um a um e verifica no backend
      const demo = desafio.demo;
      // a conferência no servidor começa JÁ, em paralelo com a digitação animada
      // um pedido por desafio (o código é de uso único; o StrictMode roda este efeito duas vezes em dev)
      let pedido = pedidosDemo.get(desafio.id);
      if (!pedido) {
        pedido = api.verificarCodigo(desafio.id, demo);
        pedido.catch(() => {}); // o erro é tratado em verificarReal
        pedidosDemo.set(desafio.id, pedido);
      }
      agendar(() => {
        for (let k = 0; k < 6; k++) {
          agendar(() => {
            setCodigo(demo.slice(0, k + 1));
          }, k * 110);
        }
        agendar(() => {
          void verificarReal(desafio.id, demo, runId, pedido);
        }, 6 * 110 + 140);
      }, 300);
    } else {
      agendar(() => inputRef.current?.focus(), 350);
    }

    return () => {
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativo, desafio?.id]);

  // Countdown para reenvio
  useEffect(() => {
    if (!ativo || reenviarSeg <= 0) return;
    const t = setInterval(() => setReenviarSeg((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [ativo, reenviarSeg]);

  const verificarReal = async (
    desafioId: string,
    cod: string,
    runId = runIdRef.current,
    pedido?: ReturnType<typeof api.verificarCodigo>,
  ) => {
    if (cod.length !== 6) return;
    setErro("");
    setFase("scatter");
    const inicioAnim = Date.now();

    try {
      const r = await (pedido ?? api.verificarCodigo(desafioId, cod));
      if (runIdRef.current !== runId) return;
      definirToken(r.token);

      // garante tempo mínimo para o scatter ficar visível antes de virar verde
      const decorrido = Date.now() - inicioAnim;
      if (decorrido < 650) await new Promise((res) => setTimeout(res, 650 - decorrido));
      if (runIdRef.current !== runId) return;

      setFase("ok");
      await new Promise((res) => setTimeout(res, 650));
      if (runIdRef.current !== runId) return;

      setFase("collapse");
      await new Promise((res) => setTimeout(res, 420));
      if (runIdRef.current !== runId) return;

      setFase("merged");
      await new Promise((res) => setTimeout(res, 750));
      if (runIdRef.current !== runId) return;

      aoVerificar();
    } catch (e) {
      if (runIdRef.current !== runId) return;
      setFase("typing");
      setErro(e instanceof ErroApi ? e.message : "Código inválido. Tente novamente.");
      inputRef.current?.focus();
    }
  };

  const reenviar = async () => {
    if (!desafio || reenviando || reenviarSeg > 0) return;
    setReenviando(true);
    setErro("");
    try {
      const r = await api.pedirCodigo(desafio.email);
      aoAtualizarDesafio({
        id: r.desafio_id,
        email: desafio.email,
        aviso: r.mensagem,
        demo: r.codigo_demo,
      });
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível reenviar o código.");
    } finally {
      setReenviando(false);
    }
  };

  const activeIdx = Math.min(codigo.length, 5);
  const busy = fase === "scatter";
  const done = fase === "ok" || fase === "collapse" || fase === "merged";

  return (
    <div className={`panel otp ${ativo ? "live" : ""}`} aria-hidden={!ativo} {...(!ativo ? { inert: true } : {})}>
      <div className={`mailbox ${busy ? "busy" : ""}`}>
        <svg className="arc" viewBox="0 0 66 66">
          <circle cx="33" cy="33" r="31" />
        </svg>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="m4 7 8 6 8-6" />
        </svg>
        <span className="notif" />
      </div>

      <h2>Verifique seu e-mail</h2>
      <p className="sub">
        Digite o código de 6 dígitos que enviamos
        <br />
        para <span className="chip">{desafio ? mascararEmail(desafio.email) : ""}</span>
      </p>

      <div className="code" aria-label="Código de verificação" onClick={() => inputRef.current?.focus()}>
        {fase === "typing" && (
          <input
            ref={inputRef}
            className="code-hidden-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && codigo.length === 6 && desafio) {
                void verificarReal(desafio.id, codigo);
              }
            }}
            aria-label="Código de 6 dígitos"
          />
        )}

        <svg className="lines" viewBox="0 0 320 164">
          <line
            x1={160 + GRID_POS[0][0]}
            y1={82 + GRID_POS[0][1]}
            x2={160 + GRID_POS[5][0]}
            y2={82 + GRID_POS[5][1]}
            pathLength={1}
            style={{
              strokeDashoffset: fase === "ok" ? 0 : 1,
              opacity: fase === "ok" ? 1 : 0,
            }}
          />
          <line
            x1={160 + GRID_POS[3][0]}
            y1={82 + GRID_POS[3][1]}
            x2={160 + GRID_POS[2][0]}
            y2={82 + GRID_POS[2][1]}
            pathLength={1}
            style={{
              strokeDashoffset: fase === "ok" ? 0 : 1,
              opacity: fase === "ok" ? 1 : 0,
            }}
          />
        </svg>
        <div className={`cdot ${fase === "ok" ? "on" : ""}`} />

        {ROW_X.map((rx, i) => {
          const ch = codigo[i] ?? "";
          let x = rx;
          let y = 0;
          let r = 0;
          let s = 1;
          let opacity = 1;
          if (fase === "scatter" || fase === "ok") {
            [x, y, r] = GRID_POS[i];
          } else if (fase === "collapse") {
            [x, y] = SHRINK_POS[i];
            s = 0.4;
          } else if (fase === "merged") {
            [x, y] = [0, 0];
            s = 0.25;
            opacity = 0;
          }
          const slotStyle = {
            "--x": `${x}px`,
            "--y": `${y}px`,
            "--r": `${r}deg`,
            "--s": s,
            "--fd": `${-i * 0.35}s`,
            transitionDelay: fase === "scatter" ? `${i * 60}ms` : "0ms",
            opacity,
          } as CSSProperties;

          return (
            <div
              key={i}
              className={`slot ${fase === "typing" && i === activeIdx && !ch ? "active" : ""} ${
                fase === "scatter" ? "float" : ""
              }`}
              style={slotStyle}
            >
              <div className={`tile ${fase === "ok" || fase === "collapse" ? "ok" : ""}`}>
                <span className={`digit ${ch ? "on" : ""}`}>{ch}</span>
                <i className="caret" />
              </div>
            </div>
          );
        })}

        <div
          className="ring"
          style={
            {
              "--x": `${ROW_X[activeIdx]}px`,
              opacity: fase === "typing" ? 1 : 0,
            } as CSSProperties
          }
        />
        <div className={`pulse ${fase === "merged" ? "pop" : ""}`} />
        <div className={`merged ${fase === "merged" ? "show" : ""}`}>
          <CheckIcon size={34} />
        </div>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <button
        className={`btn btn-verify ${
          done ? "done" : busy ? "loading" : codigo.length === 6 ? "ready" : ""
        }`}
        type="button"
        disabled={codigo.length !== 6 || busy || done || !desafio}
        onClick={() => desafio && void verificarReal(desafio.id, codigo)}
      >
        {busy && <span className="spin" />}
        {done && <CheckIcon size={18} strokeWidth={3} />}
        <span>{done ? "Verificado" : busy ? "Verificando…" : "Verificar código"}</span>
      </button>

      <p className="resend">
        Não recebeu o código?{" "}
        <button type="button" disabled={reenviarSeg > 0 || reenviando} onClick={reenviar}>
          {reenviarSeg > 0 ? `Reenviar em 0:${String(reenviarSeg).padStart(2, "0")}` : reenviando ? "Reenviando…" : "Reenviar agora"}
        </button>
      </p>
    </div>
  );
}

/* =====================================================================
   Panel 4: Verified
   ===================================================================== */
export function PainelVerificado({
  ativo,
  aoContinuar,
}: {
  ativo: boolean;
  aoContinuar: () => void;
}) {
  return (
    <div
      className={`panel verified ${ativo ? "live" : ""}`}
      aria-hidden={!ativo}
      {...(!ativo ? { inert: true } : {})}
    >
      <div className="badge-wrap">
        <i className="halo h2" />
        <i className="halo h1" />
        <div className="badge">
          <CheckIcon size={30} />
        </div>
      </div>
      <h2 className="fade-up">Você está verificado</h2>
      <p className="sub fade-up" style={{ animationDelay: "70ms" }}>
        Seu e-mail foi confirmado e sua conta
        <br />
        está pronta para investir.
      </p>
      <div className="illus fade-up" style={{ animationDelay: "130ms" }}>
        <IlustracaoVerificado />
      </div>
      <button className="btn btn-primary fade-up" style={{ animationDelay: "190ms" }} type="button" onClick={aoContinuar}>
        Continuar
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}
