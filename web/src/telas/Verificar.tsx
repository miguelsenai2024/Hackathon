import { useEffect, useState } from "react";
import { type Conferencia, conferirRecibo, linkContrato, linkTx, REDE } from "../rede";
import { cotasTxt, encurtar } from "../formato";
import { Aviso } from "../componentes/Aviso";
import { Linha } from "../componentes/Detalhes";

export function Verificar({ txid, txHash, aoSair }: { txid: string; txHash: string; aoSair: () => void }) {
  const [c, setC] = useState<Conferencia | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    conferirRecibo(txid, txHash)
      .then(setC)
      .catch(() => setErro("Não conseguimos falar com a rede agora. Tente de novo em alguns segundos."));
  }, [txid, txHash]);

  const checagens = c
    ? [
        { ok: c.transacaoOk, texto: `A operação existe e foi concluída na rede ${REDE.nome}` },
        { ok: c.transacaoOk, texto: `Foi feita no contrato oficial do fundo (${encurtar(REDE.contrato, 6, 4)})` },
        {
          ok: c.eventoEncontrado,
          texto: c.eventoEncontrado
            ? `Ela registra este Pix e a emissão de ${cotasTxt(c.cotas ?? 0)}`
            : "Ela não registra este Pix",
        },
        {
          ok: c.marcadoNoContrato,
          texto: c.marcadoNoContrato
            ? "O contrato marcou este Pix como usado: ele não pode gerar cotas de novo"
            : "O contrato não tem registro deste Pix",
        },
      ]
    : [];
  const autentico = c ? checagens.every((x) => x.ok) : false;

  return (
    <section className="subpage" aria-label="Conferência de recibo">
      <header className="subpage-top">
        <button className="round-btn" type="button" aria-label="Voltar" onClick={aoSair}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1>Conferir recibo</h1>
      </header>

      <div className="subpage-sheet">
        <div className="sp-card">
          <p className="sp-kicker">Conferência independente</p>
          <h2>Este recibo é verdadeiro?</h2>
          <p>
            Seu navegador está perguntando direto à rede pública, sem passar pelo nosso servidor. Qualquer pessoa pode
            fazer esta conferência.
          </p>

          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          {!c && !erro && (
            <div className="wait-box">
              <span className="spinner-lg" aria-hidden="true" />
              <span>Consultando a rede…</span>
            </div>
          )}

          {c && (
            <>
              <div className={`veredito ${autentico ? "ok" : "falha"}`} role="status">
                <span aria-hidden="true">{autentico ? "✓" : "✗"}</span>
                <div>
                  <strong>{autentico ? "Recibo autêntico" : "Recibo não confere"}</strong>
                  <span>
                    {autentico
                      ? `${cotasTxt(c.cotas ?? 0)} ${c.cotas === 1 ? "emitida" : "emitidas"} para este Pix${c.quando ? ` em ${c.quando.toLocaleString("pt-BR")}` : ""}.`
                      : "A rede não confirma o que este recibo diz. Não considere este investimento como feito."}
                  </span>
                </div>
              </div>

              <ul className="verificacoes">
                {checagens.map((x) => (
                  <li key={x.texto} className={x.ok ? "ok" : "falha"}>
                    <span aria-hidden="true">{x.ok ? "✓" : "✗"}</span>
                    <span>{x.texto}</span>
                  </li>
                ))}
              </ul>

              <div className="ok-card" style={{ background: "#fff" }}>
                <Linha rotulo="Pix (id)">{encurtar(txid, 10, 6)}</Linha>
                {c.bloco !== null && <Linha rotulo="Bloco">{c.bloco.toLocaleString("pt-BR")}</Linha>}
                {c.para && (
                  <Linha rotulo="Conta de destino" mono>
                    {encurtar(c.para, 8, 6)}
                  </Linha>
                )}
                <Linha rotulo="Operação" mono>
                  <a href={linkTx(txHash)} target="_blank" rel="noreferrer" style={{ color: "var(--neon-ink)" }}>
                    {encurtar(txHash)}
                  </a>
                </Linha>
              </div>

              <p style={{ marginTop: 12, fontSize: 12 }}>
                O id do Pix vira uma impressão digital (<span className="mono">keccak256("pix:" + id)</span>). O contrato
                guarda essa impressão e recusa qualquer segunda emissão.{" "}
                <a href={linkContrato()} target="_blank" rel="noreferrer" style={{ color: "var(--neon-ink)", fontWeight: 600 }}>
                  Ver o contrato
                </a>
                .
              </p>
            </>
          )}
        </div>

        <button className="btn btn-primary" type="button" onClick={aoSair}>
          Ir para o aplicativo
        </button>
      </div>
    </section>
  );
}
