import { useState } from "react";

const CHAVE_VISTO = "glina_aviso_demo_local_visto";

/**
 * Faixa fixa enquanto a sessão é a demo simulada no navegador ("Entrar sem conta" sem resposta do servidor).
 * Fica por cima de todas as telas para ninguém confundir a simulação com um registro na blockchain.
 */
export function AvisoDemoLocal({ aoTentarServidor }: { aoTentarServidor: () => void }) {
  // na primeira vez da sessão o aviso abre explicado; depois fica só a faixa (toque para reabrir)
  const [aberto, setAberto] = useState(() => {
    try {
      return !sessionStorage.getItem(CHAVE_VISTO);
    } catch {
      return true;
    }
  });
  const alternar = () => {
    setAberto((a) => !a);
    try {
      sessionStorage.setItem(CHAVE_VISTO, "1");
    } catch {
      /* sem storage */
    }
  };
  return (
    <div className={`demo-local ${aberto ? "aberto" : ""}`} role="status" aria-live="polite">
      <button type="button" className="demo-local-topo" onClick={alternar} aria-expanded={aberto}>
        <span className="demo-local-ponto" aria-hidden="true" />
        <strong>Demo simulada</strong>
        <span>sem registro na blockchain</span>
        <span className="demo-local-mais" aria-hidden="true">{aberto ? "−" : "+"}</span>
      </button>
      {aberto && (
        <div className="demo-local-corpo">
          <p>
            O servidor não respondeu a tempo, então abrimos uma versão que roda só neste navegador. Pix, cotas, recibos
            e resgates são fictícios: nenhuma operação é gravada na Base Sepolia e nenhum pagamento é real.
          </p>
          <button type="button" className="demo-local-acao" onClick={aoTentarServidor}>
            Sair e tentar o servidor de novo
          </button>
        </div>
      )}
    </div>
  );
}
