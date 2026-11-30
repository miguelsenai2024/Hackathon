import { useEffect, useState } from "react";
import { api, type Cobranca, ErroApi, type LinhaDoTempo } from "../api";
import { brl, cotasTxt, encurtar, segundos } from "../formato";
import { jornada, useJornada } from "../jornada";
import { usarRepeticao } from "../usarRepeticao";
import { Aviso } from "../componentes/Aviso";
import { Detalhes, Linha } from "../componentes/Detalhes";
import { Etapas } from "../componentes/Etapas";
import { QrPix } from "../componentes/QrPix";
import { Comprovante } from "../componentes/Comprovante";
import type { Ir } from "../App";

const VALOR_COTA = 1000;
const OPCOES = [1, 5, 10, 50];

export function Investir({ ir }: { ir: Ir }) {
  const [cotas, setCotas] = useState(10);
  const [cob, setCob] = useState<Cobranca | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [pagou, setPagou] = useState(false);

  const terminou = !!cob && (cob.concluida || cob.falha);

  // acompanha o Pix até a cota confirmar ou falhar (nunca mostra sucesso antes disso)
  usarRepeticao(
    async () => {
      const c = await api.cobranca(cob!.txid);
      setCob(c);
      if (c.concluida) jornada.parar();
    },
    !!cob && !terminou,
    700,
  );

  const gerarPix = async () => {
    jornada.garantirInicio();
    setErro("");
    setOcupado(true);
    try {
      setCob(await api.criarCobranca(cotas * VALOR_COTA));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível gerar o Pix.");
    } finally {
      setOcupado(false);
    }
  };

  const pagar = async () => {
    setErro("");
    setOcupado(true);
    try {
      await api.pagarDemo(cob!.txid, "normal");
      setPagou(true);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível simular o pagamento.");
    } finally {
      setOcupado(false);
    }
  };

  if (!cob) {
    return (
      <section className="cartao">
        <h1>Quanto você quer investir?</h1>
        <p className="suave">Cada cota custa {brl(VALOR_COTA)}.</p>
        <div className="opcoes" role="radiogroup" aria-label="Quantidade de cotas">
          {OPCOES.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={cotas === n}
              className={`opcao ${cotas === n ? "marcada" : ""}`}
              onClick={() => setCotas(n)}
            >
              <strong>{brl(n * VALOR_COTA)}</strong>
              <span>{cotasTxt(n)}</span>
            </button>
          ))}
        </div>
        <div className="seletor">
          <button type="button" aria-label="Menos uma cota" onClick={() => setCotas((c) => Math.max(1, c - 1))}>
            −
          </button>
          <span>
            <strong>{cotasTxt(cotas)}</strong> · {brl(cotas * VALOR_COTA)}
          </span>
          <button type="button" aria-label="Mais uma cota" onClick={() => setCotas((c) => Math.min(1000, c + 1))}>
            +
          </button>
        </div>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao" onClick={gerarPix} disabled={ocupado}>
          {ocupado ? "Gerando Pix…" : `Pagar ${brl(cotas * VALOR_COTA)} com Pix`}
        </button>
        <button type="button" className="link" onClick={() => ir("inicio")}>
          Voltar
        </button>
      </section>
    );
  }

  if (cob.concluida && cob.recibo) return <ReciboInvestimento cob={cob} ir={ir} />;

  return (
    <section className="cartao">
      <h1>{cob.falha ? "Não foi dessa vez" : pagou ? "Quase lá" : "Pague com Pix"}</h1>
      <Etapas atual={cob.etapa ?? 1} falhou={cob.falha} />

      {cob.falha ? (
        <>
          <Aviso tipo="erro">{cob.mensagem}</Aviso>
          {cob.devolucao && (
            <Aviso tipo="info">
              Devolvemos {brl(cob.devolucao.valor_centavos)} para você. {cob.devolucao.aviso}
            </Aviso>
          )}
          <button className="botao" onClick={() => (setCob(null), setPagou(false))}>
            Gerar um novo Pix
          </button>
        </>
      ) : cob.etapa === 1 && !pagou ? (
        <>
          <p className="valor-grande">{brl(cob.valor_centavos)}</p>
          <p className="suave centro">{cotasTxt(cob.cotas)} do Fundo Glina Demo</p>
          <QrPix conteudo={cob.pix_copia_e_cola} />
          <Vencimento vence={cob.vence_em} />
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <button className="botao" onClick={pagar} disabled={ocupado}>
            {ocupado ? "Pagando…" : "Pagar no app do banco (demo)"}
          </button>
          <p className="suave pequeno centro">
            Na demonstração, este botão faz o papel do seu banco e avisa que o Pix foi pago.
          </p>
        </>
      ) : (
        <div className="aguarde">
          <span className="girando" aria-hidden />
          <p>{cob.mensagem}</p>
        </div>
      )}
    </section>
  );
}

function Vencimento({ vence }: { vence: string }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((new Date(vence).getTime() - agora) / 1000));
  return (
    <p className="suave pequeno centro">
      Este Pix vence em {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </p>
  );
}

function ReciboInvestimento({ cob, ir }: { cob: Cobranca; ir: Ir }) {
  const { inicio, fim } = useJornada();
  const [linha, setLinha] = useState<LinhaDoTempo | null>(null);
  const r = cob.recibo!;
  const total = inicio && fim ? fim - inicio : null;

  useEffect(() => {
    api.linhaDoTempoCobranca(cob.txid).then(setLinha).catch(() => {});
  }, [cob.txid]);

  return (
    <section className="cartao recibo">
      <div className="recibo-topo">
        <span className="recibo-icone" aria-hidden>✓</span>
        <h1>Pronto! Suas cotas chegaram.</h1>
        <p className="valor-grande">{cotasTxt(r.cotas)}</p>
        <p className="suave">{brl(r.valor_centavos)} investidos no Fundo Glina Demo</p>
      </div>

      <div className="tempos">
        {total !== null && (
          <div className={total <= 60_000 ? "ok" : "lento"}>
            <span>Jornada completa</span>
            <strong>{segundos(total)}</strong>
          </div>
        )}
        {cob.duracao_ms !== null && (
          <div>
            <span>Do Pix à cota</span>
            <strong>{segundos(cob.duracao_ms)}</strong>
          </div>
        )}
      </div>

      <div className="tabela">
        <Linha rotulo="Pagamento">{encurtar(r.id_pagamento, 12, 6)}</Linha>
        <Linha rotulo="Valor">{brl(r.valor_centavos)}</Linha>
        <Linha rotulo="Quantidade">{cotasTxt(r.cotas)}</Linha>
        <Linha rotulo="Situação">Confirmado</Linha>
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
          {r.id_pagamento}
        </Linha>
        {linha && (
          <>
            <p className="pequeno forte">Linha do tempo</p>
            <ol className="eventos">
              {linha.eventos.map((e, i) => (
                <li key={i}>
                  <span className="mono">+{segundos(e.ms_desde_o_inicio)}</span> {e.evento}
                  {typeof e.resultado === "string" ? ` · ${e.resultado}` : ""}
                </li>
              ))}
            </ol>
            <p className="pequeno">
              Avisos de pagamento: {linha.resumo.avisos_de_pagamento_recebidos} · emissões confirmadas:{" "}
              {linha.resumo.emissoes_confirmadas}
            </p>
          </>
        )}
      </Detalhes>

      <button className="botao" onClick={() => ir("inicio")}>
        Ver minha conta
      </button>
    </section>
  );
}
