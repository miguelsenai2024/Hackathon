import { useCallback, useEffect, useState } from "react";
import { api, type Transparencia } from "../api";
import { cotasNaRede, linkContrato, REDE } from "../rede";
import { brl, cotasTxt } from "../formato";
import { usarRepeticao } from "../usarRepeticao";
import { Aviso } from "../componentes/Aviso";

/**
 * Prova de lastro ao vivo (pública).
 * Junta duas fontes que não dependem uma da outra:
 *  - o total de cotas lido pelo navegador DIRETO do contrato;
 *  - o saldo da conta de custódia (o dinheiro em reais), que vem do nosso registro.
 * Se cotas × valor da cota = dinheiro guardado, cada cota tem dinheiro por trás. Se não bater, a tela diz.
 */
export function Lastro({ voltar }: { voltar: () => void }) {
  const [t, setT] = useState<Transparencia | null>(null);
  const [naRede, setNaRede] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [lidoEm, setLidoEm] = useState<Date | null>(null);

  const ler = useCallback(async () => {
    try {
      const [tr, rede] = await Promise.all([api.transparencia(), cotasNaRede()]);
      setT(tr);
      setNaRede(rede);
      setLidoEm(new Date());
      setErro("");
    } catch {
      setErro("Não conseguimos ler uma das fontes agora. Tentando de novo…");
    }
  }, []);

  useEffect(() => {
    ler();
  }, [ler]);
  usarRepeticao(ler, true, 10_000);

  if (!t || naRede === null) {
    return (
      <section className="cartao">
        {erro ? <Aviso tipo="erro">{erro}</Aviso> : <div className="aguarde"><span className="girando" aria-hidden /></div>}
      </section>
    );
  }

  const cota = t.valor_cota_centavos;
  const precisa = naRede * cota; // dinheiro que deveria existir para cobrir todas as cotas
  const guardado = t.custodia.saldo_centavos - t.custodia.resgates_a_pagar_centavos;
  const difCotas = naRede - t.registro.cotas_em_circulacao;
  const difDinheiro = guardado - precisa;
  const emResgate = t.registro.cotas_em_resgate;
  const redeBate = difCotas === 0 || (difCotas < 0 && -difCotas <= emResgate); // resgate em voo: já saiu da rede
  const lastroOk = redeBate && difDinheiro >= 0;
  const outraRede = t.rede !== "base-sepolia";

  return (
    <>
      <section className="cartao">
        <p className="sobretitulo">Transparência</p>
        <h1>Cada cota tem dinheiro por trás?</h1>
        <p className="suave">
          Conferimos ao vivo, a cada 10 segundos, duas fontes que não dependem uma da outra: as cotas que existem na rede
          e o dinheiro guardado na conta de custódia.
        </p>

        {outraRede && (
          <Aviso tipo="atencao">
            O servidor está em uma rede de demonstração local ({t.rede}). A leitura direta abaixo é da {REDE.nome} e não vai
            bater.
          </Aviso>
        )}

        <div className={`veredito ${lastroOk ? "ok" : "falha"}`} role="status">
          <span aria-hidden>{lastroOk ? "✓" : "!"}</span>
          <div>
            <strong>{lastroOk ? "Lastro conferido" : "Divergência encontrada"}</strong>
            <span>
              {lastroOk
                ? `As ${cotasTxt(naRede)} da rede estão cobertas por ${brl(guardado)} na custódia.`
                : !redeBate
                  ? `A rede tem ${cotasTxt(Math.abs(difCotas))} ${difCotas > 0 ? "a mais" : "a menos"} do que o nosso registro. Isso precisa ser investigado antes de qualquer novo investimento.`
                  : `Faltam ${brl(-difDinheiro)} na custódia para cobrir todas as cotas.`}
            </span>
          </div>
        </div>
      </section>

      <section className="cartao">
        <div className="conta-lastro">
          <div>
            <span>Cotas na rede</span>
            <strong>{naRede.toLocaleString("pt-BR")}</strong>
            <em>lido agora, direto do contrato</em>
          </div>
          <div className="operador">×</div>
          <div>
            <span>Valor da cota</span>
            <strong>{brl(cota)}</strong>
          </div>
          <div className="operador">=</div>
          <div>
            <span>Precisa existir</span>
            <strong>{brl(precisa)}</strong>
          </div>
        </div>

        <div className="tabela">
          <div className="linha">
            <span>Dinheiro na custódia</span>
            <span>{brl(t.custodia.saldo_centavos)}</span>
          </div>
          {t.custodia.resgates_a_pagar_centavos > 0 && (
            <div className="linha">
              <span>Resgates ainda sendo pagos</span>
              <span>− {brl(t.custodia.resgates_a_pagar_centavos)}</span>
            </div>
          )}
          <div className="linha">
            <span>Cotas no nosso registro</span>
            <span className={redeBate ? "" : "texto-erro"}>{t.registro.cotas_em_circulacao.toLocaleString("pt-BR")}</span>
          </div>
          <div className="linha">
            <span>Sobra (ou falta) de dinheiro</span>
            <span className={difDinheiro < 0 ? "texto-erro" : ""}>{brl(difDinheiro)}</span>
          </div>
          <div className="linha">
            <span>Pessoas que investiram</span>
            <span>{t.registro.investidores}</span>
          </div>
        </div>

        <p className="suave pequeno">
          {t.custodia.aviso} Total de cotas lido pelo seu navegador em {REDE.rpc.replace(/^https?:\/\//, "")}, sem passar
          pelo nosso servidor{lidoEm ? `, às ${lidoEm.toLocaleTimeString("pt-BR")}` : ""}.{" "}
          <a href={linkContrato()} target="_blank" rel="noreferrer">
            Ver o contrato
          </a>
          .
        </p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </section>

      <button type="button" className="link centro bloco" onClick={voltar}>
        ← Voltar
      </button>
    </>
  );
}
