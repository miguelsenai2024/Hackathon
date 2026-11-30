import { useState } from "react";
import { definirToken, temSessao } from "./api";
import { jornada } from "./jornada";
import { Cronometro } from "./componentes/Cronometro";
import { Entrar } from "./telas/Entrar";
import { Inicio } from "./telas/Inicio";
import { Investir } from "./telas/Investir";
import { Resgatar } from "./telas/Resgatar";
import { Bastidores } from "./telas/Bastidores";

export type Tela = "entrar" | "inicio" | "investir" | "resgatar" | "bastidores";
export type Ir = (t: Tela) => void;

export function App() {
  const [tela, setTela] = useState<Tela>(temSessao() ? "inicio" : "entrar");

  const ir: Ir = (t) => {
    if (t !== "investir" && t !== "entrar") jornada.zerar();
    setTela(t);
    window.scrollTo(0, 0);
  };

  const sair = () => {
    definirToken(null);
    jornada.zerar();
    setTela("entrar");
  };

  return (
    <div className="app">
      <header className="topo">
        <button type="button" className="marca" onClick={() => temSessao() && ir("inicio")} aria-label="Início">
          <img src="/icone.svg" alt="" width={28} height={28} />
          <span>Cota em 60s</span>
        </button>
        {tela !== "entrar" && (
          <button type="button" className="link" onClick={sair}>
            Sair
          </button>
        )}
      </header>
      <Cronometro />
      <main className="conteudo">
        {tela === "entrar" && <Entrar aoEntrar={() => setTela("investir")} />}
        {tela === "inicio" && <Inicio ir={ir} />}
        {tela === "investir" && <Investir ir={ir} />}
        {tela === "resgatar" && <Resgatar ir={ir} />}
        {tela === "bastidores" && <Bastidores ir={ir} />}
      </main>
      <footer className="rodape">Demonstração do Hacklab Glina 2026 · Pix simulado · rede de teste</footer>
    </div>
  );
}
