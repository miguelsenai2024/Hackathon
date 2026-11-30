import { useEffect, useState } from "react";
import { api, type Carteira, ErroApi, type Resgate } from "../api";
import { brl, cotasTxt, encurtar } from "../formato";
import { usarRepeticao } from "../usarRepeticao";
import { Aviso } from "../componentes/Aviso";
import { Detalhes, Linha } from "../componentes/Detalhes";
import type { Ir } from "../App";

/**
 * Resgate em dois passos: 1) a pessoa lê a mensagem em português; 2) confirma e a conta dela assina.
 * Nada é queimado antes da confirmação.
 */
export function Resgatar({ ir }: { ir: Ir }) {
  const [cart, setCart] = useState<Carteira | null>(null);
  const [cotas, setCotas] = useState(1);
  const [res, setRes] = useState<Resgate | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api.carteira().then(setCart).catch(() => setErro("Não foi possível carregar sua conta."));
  }, []);

  // depois de confirmar: acompanha até concluir e até o dinheiro ser liberado pela conferência
  const aguardando =
    !!res && res.estado !== "AGUARDANDO_CONFIRMACAO" && !res.falha && (!res.concluido || res.pagamento?.estado === "EM_VERIFICACAO");
  usarRepeticao(async () => setRes(await api.resgate(res!.id)), aguardando, 900);

  const acao = async (fn: () => Promise<Resgate>) => {
    setErro("");
    setOcupado(true);
    try {
      setRes(await fn());
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não deu certo. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  if (!cart) return <div className="aguarde"><span className="girando" aria-hidden /></div>;
  const max = cart.cotas_disponiveis_para_resgate;
  const valorCota = cart.valor_cota_centavos;

  // passo 0: quantas cotas
  // cada passo tem sua própria `key`: assim o botão "Continuar" não vira o "Li e autorizo" no mesmo elemento
  // e um toque duplo não autoriza o resgate sem a pessoa ler a mensagem
  if (!res) {
    return (
      <section key="quantidade" className="cartao">
        <h1>Resgatar</h1>
        <p className="suave">
          Você pode resgatar até <strong>{cotasTxt(max)}</strong> agora. O dinheiro cai via Pix na sua conta.
        </p>
        {max > 0 && (
          <div className="seletor">
            <button type="button" aria-label="Menos uma cota" onClick={() => setCotas((c) => Math.max(1, c - 1))}>
              −
            </button>
            <span>
              <strong>{cotasTxt(cotas)}</strong> · {brl(cotas * valorCota)}
            </span>
            <button type="button" aria-label="Mais uma cota" onClick={() => setCotas((c) => Math.min(max, c + 1))}>
              +
            </button>
          </div>
        )}
        {max > 1 && (
          <button type="button" className="link" onClick={() => setCotas(max)}>
            Resgatar tudo
          </button>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao" onClick={() => acao(() => api.pedirResgate(cotas))} disabled={ocupado || max === 0}>
          {ocupado ? "Preparando…" : "Continuar"}
        </button>
        <button type="button" className="link" onClick={() => ir("inicio")}>
          Voltar
        </button>
      </section>
    );
  }

  // passo 1: ler e autorizar
  if (res.estado === "AGUARDANDO_CONFIRMACAO") {
    return (
      <section key="autorizar" className="cartao">
        <h1>Leia antes de autorizar</h1>
        <p className="suave">Esta é exatamente a mensagem que será assinada em seu nome:</p>
        <blockquote className="mensagem-assinar">{res.mensagem_para_assinar}</blockquote>
        <p className="suave pequeno">
          Válida até {new Date(res.prazo).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Nada
          acontece se você não confirmar.
        </p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao" onClick={() => acao(() => api.confirmarResgate(res.id))} disabled={ocupado}>
          {ocupado ? "Assinando…" : `Li e autorizo o resgate de ${brl(res.valor_centavos)}`}
        </button>
        <button type="button" className="link" onClick={() => ir("inicio")}>
          Cancelar
        </button>
      </section>
    );
  }

  // passo 2: andamento / resultado
  const pago = res.pagamento?.estado === "PAGA_SIMULADA";
  return (
    <section key="resultado" className={`cartao ${pago ? "recibo" : ""}`}>
      {res.falha ? (
        <>
          <h1>Resgate não concluído</h1>
          <Aviso tipo="erro">{res.mensagem}</Aviso>
        </>
      ) : !res.concluido || res.pagamento?.estado === "EM_VERIFICACAO" ? (
        <div className="aguarde">
          <span className="girando" aria-hidden />
          <p>{res.mensagem}</p>
        </div>
      ) : (
        <div className="recibo-topo">
          <span className={`recibo-icone ${pago ? "" : "alerta"}`} aria-hidden>
            {pago ? "✓" : "!"}
          </span>
          <h1>{pago ? "Resgate concluído" : "Pagamento em análise"}</h1>
          <p className="valor-grande">{brl(res.valor_centavos)}</p>
          <p className="suave">{res.mensagem}</p>
        </div>
      )}

      {res.recibo && (
        <>
          <div className="tabela">
            <Linha rotulo="Cotas resgatadas">{cotasTxt(res.recibo.cotas)}</Linha>
            <Linha rotulo="Valor">{brl(res.recibo.valor_centavos)}</Linha>
            <Linha rotulo="Pedido">{encurtar(res.recibo.id_resgate, 8, 4)}</Linha>
          </div>
          <p className="suave pequeno">{res.recibo.aviso}</p>
          <Detalhes>
            <Linha rotulo="Rede de teste">{res.recibo.rede}</Linha>
            {res.recibo.tx_hash && (
              <Linha rotulo="Registro (hash)" mono>
                {res.recibo.comprovante_url ? (
                  <a href={res.recibo.comprovante_url} target="_blank" rel="noreferrer">
                    {encurtar(res.recibo.tx_hash)}
                  </a>
                ) : (
                  encurtar(res.recibo.tx_hash)
                )}
              </Linha>
            )}
            {res.pagamento && res.pagamento.verificacoes.length > 0 && (
              <>
                <p className="pequeno forte">Conferência antes de liberar o dinheiro</p>
                <ul className="verificacoes">
                  {res.pagamento.verificacoes.map((v) => (
                    <li key={v.regra} className={v.ok ? "ok" : "falha"}>
                      <span aria-hidden>{v.ok ? "✓" : "✗"}</span>
                      <span>
                        <strong>{v.regra}</strong>
                        <span className="suave pequeno bloco">{v.detalhe}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Detalhes>
        </>
      )}

      <button className="botao" onClick={() => ir("inicio")}>
        Ver minha conta
      </button>
    </section>
  );
}
