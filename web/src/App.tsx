import { useState } from "react";
import { definirToken, temSessao } from "./api";
import { jornada } from "./jornada";
import { Cronometro } from "./componentes/Cronometro";
import { Entrar } from "./telas/Entrar";
import { Inicio } from "./telas/Inicio";
import { Investir } from "./telas/Investir";
import { Resgatar } from "./telas/Resgatar";
import { Bastidores } from "./telas/Bastidores";
import { Verificar } from "./telas/Verificar";
import { Lastro } from "./telas/Lastro";

export type Tela = "entrar" | "inicio" | "investir" | "resgatar" | "bastidores" | "lastro";
export type Ir = (t: Tela) => void;

// páginas públicas, abertas por link: ?verificar=<txid>&tx=<hash> (QR do recibo) e ?lastro
const params = new URLSearchParams(location.search);
const verificacao = params.get("verificar") && params.get("tx") ? { txid: params.get("verificar")!, tx: params.get("tx")! } : null;
const telaInicial = (): Tela => (params.has("lastro") ? "lastro" : temSessao() ? "inicio" : "entrar");

export function App() {
  const [tela, setTela] = useState<Tela>(telaInicial);
  const [conferindo, setConferindo] = useState(verificacao);

  const ir: Ir = (t) => {
    if (t !== "investir" && t !== "entrar") jornada.zerar();
    if (location.search) history.replaceState(null, "", "/"); // sai das páginas públicas sem recarregar
    setConferindo(null);
    setTela(t);
    window.scrollTo(0, 0);
  };

  const sair = () => {
    definirToken(null);
    jornada.zerar();
    setTela("entrar");
  };

  const inicio = () => ir(temSessao() ? "inicio" : "entrar");

  return (
    <div className="app">
      <header className="topo">
        <button type="button" className="marca" onClick={inicio} aria-label="Início">
          <img src="/icone.svg" alt="" width={28} height={28} />
          <span>Cota em 60s</span>
        </button>
        {temSessao() && tela !== "entrar" && (
          <button type="button" className="link" onClick={sair}>
            Sair
          </button>
        )}
      </header>
      <Cronometro />
      <main className="conteudo">
        {conferindo ? (
          <Verificar txid={conferindo.txid} txHash={conferindo.tx} aoSair={inicio} />
        ) : (
          <>
            {tela === "entrar" && <Entrar aoEntrar={() => setTela("investir")} />}
            {tela === "inicio" && <Inicio ir={ir} />}
            {tela === "investir" && <Investir ir={ir} />}
            {tela === "resgatar" && <Resgatar ir={ir} />}
            {tela === "bastidores" && <Bastidores ir={ir} />}
            {tela === "lastro" && <Lastro voltar={inicio} />}
          </>
        )}
      </main>
      <footer className="rodape">
        Demonstração do Hacklab Glina 2026 · Pix simulado · rede de teste
        {tela !== "lastro" && !conferindo && (
          <>
            {" · "}
            <button type="button" className="link pequeno" onClick={() => ir("lastro")}>
              Transparência
            </button>
          </>
        )}
      </footer>
    </div>
  );
}
