import { useEffect, useState } from "react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { api, type Carteira, ErroApi } from "../api";
import { brl, cotasTxt, dataHora } from "../formato";
import { jornada } from "../jornada";
import { Aviso } from "../componentes/Aviso";
import type { Ir } from "../App";

const ESTADOS: Record<string, string> = {
  COBRANCA_CRIADA: "Aguardando Pix",
  PAGAMENTO_CONFIRMADO: "Processando",
  EMISSAO_ENVIADA: "Processando",
  EMISSAO_ATRASADA: "Processando",
  EMISSAO_CONFIRMADA: "Concluído",
  EMISSAO_FALHOU: "Em análise",
  VENCIDA: "Vencido",
  VALOR_DIVERGENTE: "Devolvido",
  AGUARDANDO_CONFIRMACAO: "Aguardando você",
  ENVIADO: "Processando",
  CONFIRMADO: "Concluído",
  FALHOU: "Não concluído",
  EXPIRADO: "Expirado",
};

export function Inicio({ ir }: { ir: Ir }) {
  const [c, setC] = useState<Carteira | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api
      .carteira()
      .then(setC)
      .catch((e) => setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar sua conta."));
  }, []);

  if (erro) {
    return (
      <section className="cartao">
        <Aviso tipo="erro">{erro}</Aviso>
        <button className="botao" onClick={() => location.reload()}>
          Tentar de novo
        </button>
      </section>
    );
  }
  if (!c) return <div className="aguarde"><span className="girando" aria-hidden /></div>;

  return (
    <>
      <section className="saldo">
        <p className="suave">Olá, {c.email}</p>
        <p className="saldo-rotulo">Seu investimento</p>
        <p className="saldo-valor">{brl(c.valor_centavos)}</p>
        <p className="saldo-cotas">{cotasTxt(c.cotas)} · {brl(c.valor_cota_centavos)} cada</p>
        <div className="acoes">
          <button
            className="botao claro"
            onClick={() => {
              jornada.iniciar();
              ir("investir");
            }}
          >
            Investir
          </button>
          <button className="botao contorno" onClick={() => ir("resgatar")} disabled={c.cotas === 0}>
            Resgatar
          </button>
        </div>
      </section>

      <CadastrarPasskey />

      <section className="cartao">
        <h2>Movimentações</h2>
        {c.historico.length === 0 ? (
          <p className="suave">Nada por aqui ainda. Que tal começar com uma cota?</p>
        ) : (
          <ul className="historico">
            {c.historico.map((m) => (
              <li key={m.id}>
                <span className={`tipo ${m.tipo === "RESGATE" ? "saida" : "entrada"}`} aria-hidden>
                  {m.tipo === "RESGATE" ? "↑" : "↓"}
                </span>
                <span className="historico-texto">
                  <strong>{m.tipo === "RESGATE" ? "Resgate" : "Investimento"}</strong>
                  <span className="suave pequeno">
                    {dataHora(m.quando)} · {ESTADOS[m.estado] ?? m.estado}
                  </span>
                </span>
                <span className="historico-valor">
                  <strong>{(m.tipo === "RESGATE" ? "− " : "+ ") + cotasTxt(m.cotas)}</strong>
                  <span className="suave pequeno">{brl(m.valor_centavos)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="suave pequeno">
          Limite de hoje: investir até {brl(c.limites_hoje.investimento.disponivel_centavos)} · resgatar até{" "}
          {brl(c.limites_hoje.resgate.disponivel_centavos)}
        </p>
      </section>

      <button type="button" className="link centro bloco" onClick={() => ir("bastidores")}>
        Bastidores: testes de segurança ao vivo →
      </button>
      <button type="button" className="link centro bloco" onClick={() => ir("lastro")}>
        Transparência: cada cota tem dinheiro por trás? →
      </button>
    </>
  );
}

function CadastrarPasskey() {
  const chave = "passkey-cadastrada";
  const lido = (() => {
    try {
      return localStorage.getItem(chave) === "1";
    } catch {
      return false;
    }
  })();
  const [feito, setFeito] = useState(lido);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  if (!browserSupportsWebAuthn() || (feito && !msg)) return null;

  const cadastrar = async () => {
    setErro("");
    try {
      const { desafio_id, opcoes } = await api.opcoesCadastroPasskey();
      const resposta = await startRegistration({ optionsJSON: opcoes });
      const r = await api.cadastrarPasskey(desafio_id, resposta);
      try {
        localStorage.setItem(chave, "1");
      } catch {
        /* sem storage: só não lembra na próxima vez */
      }
      setFeito(true);
      setMsg(r.mensagem);
    } catch (e) {
      if ((e as Error).name === "NotAllowedError") return;
      setErro(e instanceof ErroApi ? e.message : "Não foi possível ativar agora.");
    }
  };

  return (
    <section className="cartao destaque">
      {msg ? (
        <Aviso tipo="ok">{msg}</Aviso>
      ) : (
        <>
          <h2>Entre mais rápido da próxima vez</h2>
          <p className="suave">Use a digital ou o rosto, como no app do seu banco. Nada de senha ou código.</p>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <button className="botao" onClick={cadastrar}>
            Ativar biometria
          </button>
        </>
      )}
    </section>
  );
}
