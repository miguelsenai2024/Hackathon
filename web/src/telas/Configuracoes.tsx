import { type ReactNode, useState, useSyncExternalStore } from "react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { api, type Carteira, ErroApi } from "../api";
import { type PreferenciaTema, tema, useTema } from "../tema";
import { Aviso } from "../componentes/Aviso";

/* ---------- Biometria ativa neste aparelho (compartilhado com o aviso da Home) ---------- */
const CHAVE_PASSKEY = "passkey-cadastrada";
const ouvintesPasskey = new Set<() => void>();

function lerPasskeySalva() {
  try {
    return localStorage.getItem(CHAVE_PASSKEY) === "1";
  } catch {
    return false;
  }
}

export function salvarPasskey(ativa: boolean) {
  try {
    if (ativa) localStorage.setItem(CHAVE_PASSKEY, "1");
    else localStorage.removeItem(CHAVE_PASSKEY);
  } catch {
    /* sem storage */
  }
  ouvintesPasskey.forEach((f) => f());
}

export function usePasskeyAtiva() {
  return useSyncExternalStore(
    (f) => {
      ouvintesPasskey.add(f);
      return () => ouvintesPasskey.delete(f);
    },
    lerPasskeySalva,
  );
}

/* ---------- Ícones de linha (mesmo traço fino da referência) ---------- */
function Icone({ children, cor }: { children: ReactNode; cor?: string }) {
  return (
    <span className={`cfg-ic ${cor ?? ""}`} aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

const Chevron = () => (
  <svg className="cfg-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 6 6 6-6 6" />
  </svg>
);

/* ---------- Miniaturas de aparência ---------- */
function Miniatura({ tipo }: { tipo: PreferenciaTema }) {
  return (
    <span className={`cfg-mini ${tipo}`} aria-hidden="true">
      <span className="cfg-mini-lado claro">
        <i className="ilha" />
        <i className="l1" />
        <i className="l2" />
        <i className="bloco" />
      </span>
      {tipo === "sistema" && (
        <span className="cfg-mini-lado escuro metade">
          <i className="ilha" />
          <i className="l1" />
          <i className="l2" />
          <i className="bloco" />
        </span>
      )}
      {tipo === "escuro" && (
        <span className="cfg-mini-lado escuro">
          <i className="ilha" />
          <i className="l1" />
          <i className="l2" />
          <i className="bloco" />
        </span>
      )}
    </span>
  );
}

const OPCOES_TEMA: { valor: PreferenciaTema; rotulo: string }[] = [
  { valor: "sistema", rotulo: "Sistema" },
  { valor: "claro", rotulo: "Claro" },
  { valor: "escuro", rotulo: "Escuro" },
];

/**
 * Tela de Configurações (engrenagem da Home): aparência, biometria, bastidores, transparência e conta.
 */
export function Configuracoes({
  carteira,
  aoFechar,
  aoAbrirBastidores,
  aoAbrirLastro,
  aoSair,
}: {
  carteira: Carteira | null;
  aoFechar: () => void;
  aoAbrirBastidores: () => void;
  aoAbrirLastro: () => void;
  aoSair: () => void;
}) {
  const { preferencia } = useTema();
  const [saindo, setSaindo] = useState<null | (() => void)>(null);
  const bioAtiva = usePasskeyAtiva();
  const [ocupadoBio, setOcupadoBio] = useState(false);
  const [bioMsg, setBioMsg] = useState("");
  const [bioErro, setBioErro] = useState("");
  const suportaBio = browserSupportsWebAuthn();

  // Fecha com a animação de saída e só depois executa a ação (voltar, abrir outra tela, sair).
  const sairCom = (acao: () => void) => {
    if (saindo) return;
    setSaindo(() => acao);
    setTimeout(acao, 280);
  };

  const alternarBiometria = async () => {
    if (ocupadoBio) return;
    setBioErro("");
    setBioMsg("");
    if (bioAtiva) {
      salvarPasskey(false);
      setBioMsg("Biometria desligada neste aparelho. Você entra com o código por e-mail.");
      return;
    }
    setOcupadoBio(true);
    try {
      const { desafio_id, opcoes } = await api.opcoesCadastroPasskey();
      const resposta = await startRegistration({ optionsJSON: opcoes });
      const r = await api.cadastrarPasskey(desafio_id, resposta);
      salvarPasskey(true);
      setBioMsg(r.mensagem);
    } catch (e) {
      if ((e as Error).name !== "NotAllowedError") {
        setBioErro(e instanceof ErroApi ? e.message : "Não foi possível ativar agora.");
      }
    } finally {
      setOcupadoBio(false);
    }
  };

  return (
    <section className={`cfg${saindo ? " saindo" : ""}`} aria-label="Configurações">
      <div className="cfg-rolagem">
        <button className="cfg-voltar" type="button" aria-label="Voltar" onClick={() => sairCom(aoFechar)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>

        <h1 className="cfg-titulo">Configurações</h1>

        {/* Aparência */}
        <h2 className="cfg-secao">Aparência</h2>
        <div className="cfg-card cfg-temas" role="radiogroup" aria-label="Aparência">
          {OPCOES_TEMA.map((o) => {
            const on = preferencia === o.valor;
            return (
              <button
                key={o.valor}
                type="button"
                role="radio"
                aria-checked={on}
                className={`cfg-tema ${on ? "on" : ""}`}
                onClick={() => tema.definir(o.valor)}
              >
                <span className="cfg-tema-moldura">
                  <Miniatura tipo={o.valor} />
                  {on && (
                    <span className="cfg-tema-check" aria-hidden="true">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    </span>
                  )}
                </span>
                <span className="cfg-tema-rotulo">{o.rotulo}</span>
              </button>
            );
          })}
        </div>

        {/* Segurança */}
        {suportaBio && (
          <>
            <h2 className="cfg-secao">Segurança</h2>
            <div className="cfg-card">
              <button
                className="cfg-linha"
                type="button"
                role="switch"
                aria-checked={bioAtiva}
                onClick={alternarBiometria}
                disabled={ocupadoBio}
              >
                <Icone cor="verde">
                  <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
                  <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5c1.4 1.1 3.6 1.1 5 0" />
                </Icone>
                <span className="cfg-rotulo">{ocupadoBio ? "Ativando biometria…" : "Entrar com biometria"}</span>
                <span className={`cfg-chave ${bioAtiva ? "on" : ""} ${ocupadoBio ? "ocupada" : ""}`} aria-hidden="true">
                  <i />
                </span>
              </button>
            </div>
            {(bioMsg || bioErro) && (
              <div className="cfg-aviso">
                {bioMsg && <Aviso tipo="ok">{bioMsg}</Aviso>}
                {bioErro && <Aviso tipo="erro">{bioErro}</Aviso>}
              </div>
            )}
          </>
        )}

        {/* Auditoria */}
        <h2 className="cfg-secao">Auditoria</h2>
        <div className="cfg-card">
          <button className="cfg-linha" type="button" onClick={() => sairCom(aoAbrirBastidores)}>
            <Icone>
              <path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6l-7-3Z" />
              <path d="m9 12 2 2 4-4" />
            </Icone>
            <span className="cfg-rotulo">Bastidores</span>
            <span className="cfg-valor">Testes ao vivo</span>
            <Chevron />
          </button>
          <button className="cfg-linha" type="button" onClick={() => sairCom(aoAbrirLastro)}>
            <Icone>
              <path d="M12 4v16M8 20h8M5 7h14" />
              <path d="M5 7 2.5 13a2.5 2.5 0 0 0 5 0L5 7ZM19 7l-2.5 6a2.5 2.5 0 0 0 5 0L19 7Z" />
            </Icone>
            <span className="cfg-rotulo">Transparência</span>
            <span className="cfg-valor">Prova de lastro</span>
            <Chevron />
          </button>
        </div>

        {/* Conta */}
        <h2 className="cfg-secao">Conta</h2>
        <div className="cfg-card">
          {carteira && (
            <div className="cfg-linha estatica">
              <Icone>
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="m4 7 8 6 8-6" />
              </Icone>
              <span className="cfg-rotulo">E-mail</span>
              <span className="cfg-valor cfg-email">{carteira.email}</span>
            </div>
          )}
          <button className="cfg-linha perigo" type="button" onClick={() => sairCom(aoSair)}>
            <Icone cor="vermelho">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5M21 12H9" />
            </Icone>
            <span className="cfg-rotulo">Sair da conta</span>
          </button>
        </div>

        <p className="cfg-rodape">Nexus Bank Demo</p>
      </div>
    </section>
  );
}
