import { useEffect, useState } from "react";
import { type Conferencia, conferirRecibo, linkContrato, linkTx, REDE } from "../rede";
import { cotasTxt, encurtar } from "../formato";
import { Aviso } from "../componentes/Aviso";
import { Linha } from "../componentes/Detalhes";

/**
 * Página pública (sem login) aberta pelo QR do recibo.
 * Quem abre não precisa confiar em nós: o navegador pergunta direto à rede se aquele Pix virou cotas.
 */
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
    <>
      <section className="cartao">
        <p className="sobretitulo">Conferência independente</p>
        <h1>Este recibo é verdadeiro?</h1>
        <p className="suave">
          Seu navegador está perguntando direto à rede pública, sem passar pelo nosso servidor. Qualquer pessoa pode
          fazer esta conferência.
        </p>

        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!c && !erro && (
          <div className="aguarde">
            <span className="girando" aria-hidden />
            <p>Consultando a rede…</p>
          </div>
        )}

        {c && (
          <>
            <div className={`veredito ${autentico ? "ok" : "falha"}`} role="status">
              <span aria-hidden>{autentico ? "✓" : "✗"}</span>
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
                  <span aria-hidden>{x.ok ? "✓" : "✗"}</span>
                  <span>{x.texto}</span>
                </li>
              ))}
            </ul>

            <div className="tabela">
              <Linha rotulo="Pix (id)">{encurtar(txid, 10, 6)}</Linha>
              {c.bloco !== null && <Linha rotulo="Bloco">{c.bloco.toLocaleString("pt-BR")}</Linha>}
              {c.para && (
                <Linha rotulo="Conta de destino" mono>
                  {encurtar(c.para, 8, 6)}
                </Linha>
              )}
              <Linha rotulo="Operação" mono>
                <a href={linkTx(txHash)} target="_blank" rel="noreferrer">
                  {encurtar(txHash)}
                </a>
              </Linha>
            </div>
            <p className="suave pequeno">
              Como funciona: o id do Pix vira uma impressão digital (<span className="mono">keccak256("pix:" + id)</span>
              ). O contrato guarda essa impressão quando emite as cotas e recusa qualquer segunda emissão com ela.{" "}
              <a href={linkContrato()} target="_blank" rel="noreferrer">
                Ver o contrato
              </a>
              .
            </p>
          </>
        )}
      </section>
      <button type="button" className="link centro bloco" onClick={aoSair}>
        Conhecer o Cota em 60s →
      </button>
    </>
  );
}
