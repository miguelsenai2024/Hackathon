import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Carteira, definirToken, emModoLocal, ErroApi, type Movimento, temSessao } from "./api";
import { AvisoDemoLocal } from "./componentes/AvisoDemoLocal";
import { jornada } from "./jornada";
import { BarraStatus } from "./componentes/BarraStatus";
import { Hero3D } from "./componentes/Hero3D";
import { Abertura } from "./componentes/Abertura";
import {
  type DesafioLogin,
  PainelLogin,
  PainelOnboarding,
  PainelOtp,
  PainelVerificado,
} from "./telas/Entrar";
import { InicioHistorico, InicioTopo, ModalDetalheMovimento } from "./telas/Inicio";
import { Configuracoes } from "./telas/Configuracoes";
import { useTema } from "./tema";
import { Investir } from "./telas/Investir";
import { Resgatar } from "./telas/Resgatar";
import { Bastidores } from "./telas/Bastidores";
import { Lastro } from "./telas/Lastro";
import { Verificar } from "./telas/Verificar";

type Fase = "onboarding" | "login" | "otp" | "verified" | "dash";
type Sobreposicao = null | "investir" | "resgatar" | "bastidores" | "lastro";

const params = new URLSearchParams(location.search);
const verificacaoInicial =
  params.get("verificar") && params.get("tx")
    ? { txid: params.get("verificar")!, tx: params.get("tx")! }
    : null;
const lastroInicial = params.has("lastro");

export function App() {
  const [fase, setFase] = useState<Fase>(() => (temSessao() ? "dash" : "onboarding"));
  const [sobreposicao, setSobreposicao] = useState<Sobreposicao>(() => (lastroInicial ? "lastro" : null));
  const [conferindo, setConferindo] = useState(verificacaoInicial);
  const [configAberta, setConfigAberta] = useState(false);
  const [movimentoSelecionado, setMovimentoSelecionado] = useState<Movimento | null>(null);
  const [cotasRepetir, setCotasRepetir] = useState<number | undefined>(undefined);
  const { escuro } = useTema();
  // Tela de abertura: só ao abrir/recarregar o site sem conta logada; depois desce revelando o app.
  const [abertura, setAbertura] = useState<"visivel" | "saindo" | "fim">(() => (temSessao() ? "fim" : "visivel"));

  const [desafio, setDesafio] = useState<DesafioLogin | null>(null);
  const [carteira, setCarteira] = useState<Carteira | null>(null);
  const [erroCarteira, setErroCarteira] = useState("");
  const [carregandoCarteira, setCarregandoCarteira] = useState(false);
  const [destacarPrimeiro, setDestacarPrimeiro] = useState(false);
  const [prontoAnim, setProntoAnim] = useState(false);

  const sheetRef = useRef<HTMLElement | null>(null);
  const onboardingRef = useRef<HTMLDivElement | null>(null);

  // Calcula --offset da sheet na tela de onboarding (exatamente como em reference/index.html)
  useEffect(() => {
    const sheet = sheetRef.current;
    const onb = onboardingRef.current;
    if (!sheet || !onb) return;
    const atualizar = () => {
      sheet.style.setProperty("--offset", `${Math.max(0, sheet.offsetHeight - onb.offsetHeight)}px`);
    };
    atualizar();
    const ro = new ResizeObserver(atualizar);
    ro.observe(sheet);
    ro.observe(onb);
    document.fonts?.ready.then(atualizar);
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setProntoAnim(true)));
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const carregarCarteira = useCallback(async (destacar = false) => {
    setErroCarteira("");
    setCarregandoCarteira(true);
    try {
      const dados = await api.carteira();
      setCarteira(dados);
      if (destacar) {
        setDestacarPrimeiro(true);
        setTimeout(() => setDestacarPrimeiro(false), 2000);
      }
    } catch (e) {
      if (e instanceof ErroApi && e.http === 401) {
        definirToken(null);
        setCarteira(null);
        setFase("login");
        return;
      }
      setErroCarteira(e instanceof ErroApi ? e.message : "Não foi possível carregar sua conta.");
    } finally {
      setCarregandoCarteira(false);
    }
  }, []);

  // Carrega a carteira sempre que entrar na Home (dash)
  useEffect(() => {
    if (fase === "dash" && temSessao()) {
      void carregarCarteira(false);
    }
  }, [fase, carregarCarteira]);

  const limparQueryPublica = () => {
    if (location.search) history.replaceState(null, "", location.pathname);
  };

  const sairDaConta = () => {
    definirToken(null);
    jornada.zerar();
    setConfigAberta(false);
    setMovimentoSelecionado(null);
    setSobreposicao(null);
    setCarteira(null);
    setDesafio(null);
    setFase("onboarding");
  };

  const voltarDoTopo = () => {
    if (fase === "otp") {
      setFase("login");
    } else if (fase === "login") {
      setFase("onboarding");
    }
  };

  const screenClasses = [
    "screen",
    !prontoAnim ? "no-anim" : "",
    fase !== "onboarding" ? "is-login" : "",
    fase === "otp" || fase === "verified" ? "is-otp" : "",
    fase === "verified" ? "is-verified" : "",
    fase === "dash" ? "is-dash" : "",
    // Configurações no tema claro tem fundo claro: a barra de status fica escura.
    configAberta && !escuro ? "status-escura" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="phone" data-tema={escuro ? "escuro" : "claro"}>
      <div className={screenClasses} id="screen">
        <BarraStatus />

        <Hero3D loginMode={fase !== "onboarding"} sheetRef={sheetRef} />

        <button
          className="back"
          type="button"
          aria-label="Voltar"
          tabIndex={fase === "login" || fase === "otp" ? 0 : -1}
          onClick={voltarDoTopo}
        >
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

        {/* Home (topo escuro): engrenagem única, Total investido fixo, Investir + Resgatar */}
        <InicioTopo
          ativo={fase === "dash" && !sobreposicao && !conferindo && !movimentoSelecionado}
          carteira={carteira}
          aoInvestir={() => {
            setCotasRepetir(undefined);
            jornada.garantirInicio();
            setSobreposicao("investir");
          }}
          aoResgatar={() => {
            setCotasRepetir(undefined);
            jornada.zerar();
            setSobreposicao("resgatar");
          }}
          aoAbrirConfig={() => setConfigAberta(true)}
        />

        {/* Sheet animada única: Onboarding -> Login -> OTP -> Verificado -> Histórico */}
        <section className="sheet" ref={sheetRef}>
          <PainelOnboarding
            ativo={fase === "onboarding"}
            panelRef={onboardingRef}
            aoComecar={() => setFase("login")}
          />

          <PainelLogin
            ativo={fase === "login"}
            aoEnviarCodigo={(d) => {
              setDesafio(d);
              setFase("otp");
            }}
            aoEntrarBiometria={() => {
              setFase("dash");
            }}
          />

          <PainelOtp
            desafio={desafio}
            ativo={fase === "otp"}
            aoAtualizarDesafio={setDesafio}
            aoVerificar={() => setFase("verified")}
          />

          <PainelVerificado
            ativo={fase === "verified"}
            aoContinuar={() => setFase("dash")}
          />

          <InicioHistorico
            ativo={fase === "dash" && !sobreposicao && !conferindo && !movimentoSelecionado}
            carteira={carteira}
            erro={erroCarteira}
            carregando={carregandoCarteira}
            destacarPrimeiro={destacarPrimeiro}
            aoRecarregar={() => void carregarCarteira(false)}
            aoSelecionarMovimento={(m) => setMovimentoSelecionado(m)}
          />
        </section>

        {/* Modal de detalhes ao clicar em uma movimentação do histórico */}
        {movimentoSelecionado && (
          <ModalDetalheMovimento
            movimento={movimentoSelecionado}
            podeResgatar={!!carteira && carteira.cotas_disponiveis_para_resgate > 0}
            aoFechar={() => setMovimentoSelecionado(null)}
            aoRepetir={(m) => {
              setMovimentoSelecionado(null);
              setCotasRepetir(m.cotas);
              if (m.tipo === "INVESTIMENTO") {
                jornada.garantirInicio();
                setSobreposicao("investir");
              } else {
                jornada.zerar();
                setSobreposicao("resgatar");
              }
            }}
            aoConferirNaRede={(txid, txHash) => {
              setMovimentoSelecionado(null);
              setConferindo({ txid, tx: txHash });
            }}
          />
        )}

        {/* Fluxo Investir */}
        {sobreposicao === "investir" && (
          <Investir
            valorCotaCentavos={carteira?.valor_cota_centavos ?? 1000}
            cotasIniciais={cotasRepetir}
            aoFechar={() => {
              jornada.zerar();
              setCotasRepetir(undefined);
              setSobreposicao(null);
            }}
            aoConcluir={() => {
              jornada.zerar();
              setCotasRepetir(undefined);
              setSobreposicao(null);
              void carregarCarteira(true);
            }}
          />
        )}

        {/* Fluxo Resgatar */}
        {sobreposicao === "resgatar" && (
          <Resgatar
            carteiraInicial={carteira}
            cotasIniciais={cotasRepetir}
            aoFechar={() => {
              setCotasRepetir(undefined);
              setSobreposicao(null);
            }}
            aoConcluir={() => {
              setCotasRepetir(undefined);
              setSobreposicao(null);
              void carregarCarteira(true);
            }}
          />
        )}

        {/* Tela de Configurações (engrenagem) */}
        {configAberta && (
          <Configuracoes
            carteira={carteira}
            aoFechar={() => setConfigAberta(false)}
            aoAbrirBastidores={() => {
              setConfigAberta(false);
              setSobreposicao("bastidores");
            }}
            aoAbrirLastro={() => {
              setConfigAberta(false);
              setSobreposicao("lastro");
            }}
            aoSair={sairDaConta}
          />
        )}

        {/* Tela Bastidores */}
        {sobreposicao === "bastidores" && (
          <Bastidores
            voltar={() => {
              setSobreposicao(null);
              void carregarCarteira(false);
            }}
          />
        )}

        {/* Tela Transparência / Lastro */}
        {sobreposicao === "lastro" && (
          <Lastro
            voltar={() => {
              limparQueryPublica();
              setSobreposicao(null);
            }}
          />
        )}

        {/* Tela pública de conferência de recibo (?verificar=...&tx=...) */}
        {conferindo && (
          <Verificar
            txid={conferindo.txid}
            txHash={conferindo.tx}
            aoSair={() => {
              limparQueryPublica();
              setConferindo(null);
            }}
          />
        )}

        {abertura !== "fim" && (
          <Abertura aoSair={() => setAbertura("saindo")} aoTerminar={() => setAbertura("fim")} />
        )}

        {fase === "dash" && emModoLocal() && <AvisoDemoLocal aoTentarServidor={sairDaConta} />}

        <div className="home-indicator" aria-hidden="true" />
      </div>
    </div>
  );
}
