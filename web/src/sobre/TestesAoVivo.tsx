import { useRef, useState } from "react";
import { api, type Cobranca, definirToken, ErroApi, temSessao } from "../api";
import { brl, encurtar, segundos } from "../formato";
import { CASOS, type Caso, type Conferencia, conferir, type Envio, gerarPix, simularBanco } from "../testes";

/* ------------------------------------------------------------------ sessão */

type Sessao = { estado: "nenhuma" | "criando" | "pronta" | "erro"; rotulo?: string; erro?: string };

/**
 * Os testes precisam de uma conta (cada um cria um Pix de R$ 10).
 * Se a pessoa já entrou no app nesta aba, usa a conta dela; senão cria uma conta de visitante
 * descartável, que vive só nesta página (não fica salva no navegador).
 */
async function garantirSessao(): Promise<string> {
  if (temSessao()) return "sua conta do app";
  const email = `visitante-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const desafio = await api.pedirCodigo(email);
  if (!desafio.codigo_demo) {
    throw new ErroApi(0, "SEM_CODIGO_DEMO", "Este servidor não mostra o código de login na tela. Entre pelo app e volte para rodar os testes.");
  }
  const { token } = await api.verificarCodigo(desafio.desafio_id, desafio.codigo_demo);
  definirToken(token, false);
  return email;
}

/* ------------------------------------------------------------------ estado de cada cenário */

type Estado = {
  /** quantas etapas já terminaram (0 a 3) */
  feitas: 0 | 1 | 2 | 3;
  ocupado: boolean;
  erro?: string;
  t0?: number;
  cob?: Cobranca;
  envio?: Envio;
  final?: Conferencia & { ms: number };
};

const VAZIO: Estado = { feitas: 0, ocupado: false };

const situacaoDe = (e: Estado) =>
  e.ocupado ? "rodando" : e.final ? (e.final.passou ? "passou" : "falhou") : e.erro ? "erro" : e.feitas > 0 ? "andamento" : "parado";

const SELO: Record<string, string> = {
  rodando: "Rodando",
  passou: "✓ Passou",
  falhou: "✗ Diferente",
  erro: "Não rodou",
  andamento: "Em andamento",
  parado: "Não rodado",
};

/* ------------------------------------------------------------------ textos da linha do tempo */

const ROTULO_EVENTO: Record<string, string> = {
  COBRANCA_CRIADA: "Pix gerado",
  WEBHOOK: "Aviso do banco recebido",
  EMISSAO_ENVIADA: "Emissão enviada ao contrato",
  EMISSAO_CONFIRMADA: "Cota confirmada na rede",
  EMISSAO_FALHOU: "Emissão falhou",
  DEVOLUCAO_SIMULADA: "Devolução registrada",
};

function detalheEvento(ev: Record<string, unknown>) {
  if (ev.resultado) return String(ev.resultado);
  if (ev.evento === "DEVOLUCAO_SIMULADA" && typeof ev.valor_centavos === "number") return `${brl(ev.valor_centavos)} · ${ev.motivo}`;
  if (typeof ev.tx_hash === "string") return encurtar(ev.tx_hash, 8, 6);
  if (typeof ev.cotas === "number") return `${ev.cotas} cota`;
  return "";
}

const respostaOk = (r: { http: number }) => r.http >= 200 && r.http < 300;

/* ------------------------------------------------------------------ componente */

export function TestesAoVivo() {
  const [sessao, setSessao] = useState<Sessao>({ estado: "nenhuma" });
  const [estados, setEstados] = useState<Record<string, Estado>>({});
  const [ativo, setAtivo] = useState(0);
  const [todos, setTodos] = useState(false);
  const sessaoRef = useRef<Promise<boolean> | null>(null);

  const caso = CASOS[ativo];
  const est = estados[caso.cenario] ?? VAZIO;

  const atualizar = (c: Caso, f: (e: Estado) => Estado) =>
    setEstados((s) => ({ ...s, [c.cenario]: f(s[c.cenario] ?? VAZIO) }));

  const prepararSessao = () => {
    if (!sessaoRef.current) {
      setSessao({ estado: "criando" });
      sessaoRef.current = garantirSessao().then(
        (rotulo) => {
          setSessao({ estado: "pronta", rotulo });
          return true;
        },
        (e) => {
          sessaoRef.current = null;
          setSessao({ estado: "erro", erro: e instanceof ErroApi ? e.message : "Não foi possível criar a sessão de testes." });
          return false;
        },
      );
    }
    return sessaoRef.current;
  };

  /** Roda uma etapa e guarda o resultado; devolve o estado novo (ou null se falhou). */
  const etapa = async <T,>(c: Caso, fazer: () => Promise<T>, guardar: (e: Estado, r: T) => Estado): Promise<T | null> => {
    atualizar(c, (e) => ({ ...e, ocupado: true, erro: undefined }));
    try {
      const r = await fazer();
      atualizar(c, (e) => guardar({ ...e, ocupado: false }, r));
      return r;
    } catch (e) {
      const erro = e instanceof ErroApi ? e.message : "Falhou ao rodar esta etapa.";
      atualizar(c, (s) => ({ ...s, ocupado: false, erro }));
      return null;
    }
  };

  const passo1 = async (c: Caso) => {
    if (!(await prepararSessao())) return null;
    const t0 = Date.now();
    return etapa(c, gerarPix, (_e, cob) => ({ feitas: 1, ocupado: false, cob, t0 }));
  };
  const passo2 = (c: Caso, cob: Cobranca) => etapa(c, () => simularBanco(c, cob), (e, envio) => ({ ...e, feitas: 2, envio }));
  const passo3 = (c: Caso, cob: Cobranca) =>
    etapa(c, () => conferir(c, cob), (e, r) => ({ ...e, feitas: 3, final: { ...r, ms: Date.now() - (e.t0 ?? Date.now()) } }));

  /** Roda as 3 etapas em sequência; devolve false se alguma não conseguiu rodar (ex.: limite de pedidos). */
  const automatico = async (c: Caso) => {
    atualizar(c, () => VAZIO);
    const cob = await passo1(c);
    if (!cob) return false;
    if (!(await passo2(c, cob))) return false;
    return (await passo3(c, cob)) !== null;
  };

  const rodarTodos = async () => {
    setTodos(true);
    if (await prepararSessao()) {
      for (let i = 0; i < CASOS.length; i++) {
        setAtivo(i);
        // parou por erro (limite de pedidos, sem gás…): não adianta gastar os outros cenários
        if (!(await automatico(CASOS[i]))) break;
      }
    }
    setTodos(false);
  };

  const finalizados = CASOS.filter((c) => estados[c.cenario]?.final);
  const aprovados = finalizados.filter((c) => estados[c.cenario]!.final!.passou);
  const bloqueado = todos || est.ocupado;

  return (
    <div className="lab">
      {/* -------- painel geral */}
      <div className="testes-painel">
        <div>
          <p className="testes-placar">
            {finalizados.length === 0 ? (
              <>
                <strong>7</strong> cenários para você rodar
              </>
            ) : (
              <>
                <strong className={aprovados.length === finalizados.length ? "ok" : "erro"}>
                  {aprovados.length}/{finalizados.length}
                </strong>{" "}
                com o resultado esperado
              </>
            )}
          </p>
          <p className="testes-sessao">
            {sessao.estado === "nenhuma" && "Escolha um cenário e faça as 3 etapas, ou rode tudo de uma vez."}
            {sessao.estado === "criando" && "Criando uma conta de visitante para os testes…"}
            {sessao.estado === "pronta" && (
              <>
                <span className="ponto" /> Conta <span className="mono">{sessao.rotulo}</span> · Base Sepolia
              </>
            )}
            {sessao.estado === "erro" && <span className="erro">{sessao.erro}</span>}
          </p>
        </div>
        <button className="btn btn-fantasma" type="button" onClick={rodarTodos} disabled={todos}>
          {todos ? `Rodando ${ativo + 1} de 7…` : "Rodar os 7 automaticamente"}
        </button>
        <div className="testes-barra" aria-hidden="true">
          <span style={{ width: `${(finalizados.length / CASOS.length) * 100}%` }} />
        </div>
      </div>

      <div className="lab-grade">
        {/* -------- lista de cenários */}
        <nav className="lab-lista" aria-label="Cenários de teste">
          {CASOS.map((c, i) => {
            const s = situacaoDe(estados[c.cenario] ?? VAZIO);
            return (
              <button
                key={c.cenario}
                type="button"
                className={`lab-item${i === ativo ? " ativo" : ""}`}
                aria-current={i === ativo}
                onClick={() => setAtivo(i)}
                disabled={todos}
              >
                <span className="lab-item-n">{String(i + 1).padStart(2, "0")}</span>
                <span className="lab-item-texto">
                  <strong>{c.titulo}</strong>
                  <span>{c.esperado}</span>
                </span>
                <span className={`lab-ponto ${s}`} aria-label={SELO[s]} />
              </button>
            );
          })}
        </nav>

        {/* -------- cenário escolhido */}
        <article className="lab-painel" key={caso.cenario}>
          <header className="lab-cabeca">
            <div>
              <p className="teste-n">Cenário {String(ativo + 1).padStart(2, "0")} de 07</p>
              <h3>{caso.titulo}</h3>
            </div>
            <span className={`selo ${situacaoDe(est)}`}>{SELO[situacaoDe(est)]}</span>
          </header>

          <div className="lab-contexto">
            <div>
              <h4>A situação real</h4>
              <p>{caso.situacao}</p>
            </div>
            <div>
              <h4>Por que importa</h4>
              <p>{caso.porque}</p>
            </div>
          </div>

          <div className="lab-espera">
            <span>Resultado esperado</span>
            <strong>{caso.esperado}</strong>
            <code className="mono">
              {caso.emissoes} {caso.emissoes === 1 ? "emissão" : "emissões"} · estado {caso.estadoFinal}
            </code>
          </div>

          <h4 className="lab-titulo-etapas">Faça você mesmo, em 3 etapas</h4>
          <ol className="etapas-lab">
            {/* ---------- etapa 1 */}
            <li className={`etapa-lab ${est.feitas >= 1 ? "feita" : "atual"}`}>
              <span className="etapa-n">{est.feitas >= 1 ? "✓" : 1}</span>
              <div className="etapa-corpo">
                <h5>Gerar um Pix de R$ 10</h5>
                <p>
                  A API cria uma cobrança Pix com um <b>txid</b> único e prazo de 10 minutos. É esse id que amarra o
                  pagamento a, no máximo, uma emissão de cota.
                </p>
                {est.cob ? (
                  <dl className="saida">
                    <div>
                      <dt>txid</dt>
                      <dd className="mono">{est.cob.txid}</dd>
                    </div>
                    <div>
                      <dt>valor</dt>
                      <dd>
                        {brl(est.cob.valor_centavos)} · {est.cob.cotas} cota
                      </dd>
                    </div>
                    <div>
                      <dt>vence</dt>
                      <dd>{new Date(est.cob.vence_em).toLocaleTimeString("pt-BR")}</dd>
                    </div>
                    <div>
                      <dt>estado</dt>
                      <dd className="mono">{est.cob.estado}</dd>
                    </div>
                  </dl>
                ) : (
                  <button className="btn btn-primario btn-p" type="button" disabled={bloqueado} onClick={() => passo1(caso)}>
                    {est.ocupado ? "Gerando…" : "1. Gerar Pix"}
                  </button>
                )}
              </div>
            </li>

            {/* ---------- etapa 2 */}
            <li className={`etapa-lab ${est.feitas >= 2 ? "feita" : est.feitas === 1 ? "atual" : "futura"}`}>
              <span className="etapa-n">{est.feitas >= 2 ? "✓" : 2}</span>
              <div className="etapa-corpo">
                <h5>Simular o banco</h5>
                <p>{caso.envio}</p>
                <div className="aviso-cod" aria-label="Aviso de pagamento enviado">
                  <span className="aviso-cod-titulo">POST /webhooks/pix</span>
                  {caso.aviso(est.cob?.txid ?? "(o txid da etapa 1)").map((l) => (
                    <div key={l.campo} className={`aviso-linha${l.mudou ? " mudou" : ""}`}>
                      <span>{l.campo}</span>
                      <span>{l.valor}</span>
                    </div>
                  ))}
                </div>
                {est.envio ? (
                  <div className="respostas">
                    <p className="saida-rotulo">Resposta do servidor a cada aviso</p>
                    <div className="respostas-lista">
                      {est.envio.respostas.map((r, i) => (
                        <span key={i} className={`resposta ${respostaOk(r) ? "ok" : "recusa"}`}>
                          <b>{r.http}</b> {r.resultado}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <button
                    className="btn btn-primario btn-p"
                    type="button"
                    disabled={bloqueado || est.feitas < 1}
                    onClick={() => est.cob && passo2(caso, est.cob)}
                  >
                    {est.ocupado && est.feitas === 1 ? "Enviando…" : `2. ${caso.acaoBanco}`}
                  </button>
                )}
              </div>
            </li>

            {/* ---------- etapa 3 */}
            <li className={`etapa-lab ${est.feitas >= 3 ? "feita" : est.feitas === 2 ? "atual" : "futura"}`}>
              <span className="etapa-n">{est.feitas >= 3 ? "✓" : 3}</span>
              <div className="etapa-corpo">
                <h5>Conferir o resultado</h5>
                <p>O que o servidor faz com {caso.cenario === "rajada" ? "esses avisos" : caso.cenario === "duplicado" ? "os dois avisos" : "esse aviso"}:</p>
                <ol className="servidor">
                  {caso.servidor.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                {est.final ? (
                  <Veredito caso={caso} final={est.final} />
                ) : (
                  <button
                    className="btn btn-primario btn-p"
                    type="button"
                    disabled={bloqueado || est.feitas < 2}
                    onClick={() => est.cob && passo3(caso, est.cob)}
                  >
                    {est.ocupado && est.feitas === 2
                      ? caso.emissoes
                        ? "Esperando a rede confirmar…"
                        : "Conferindo…"
                      : "3. Conferir na API e na rede"}
                  </button>
                )}
              </div>
            </li>
          </ol>

          {est.erro && <p className="teste-erro">{est.erro}</p>}

          <footer className="lab-rodape">
            <button className="btn btn-secundario" type="button" disabled={bloqueado} onClick={() => automatico(caso)}>
              {est.feitas === 0 ? "Rodar as 3 etapas automaticamente" : "Recomeçar e rodar automaticamente"}
            </button>
            {est.feitas > 0 && (
              <button className="lab-limpar" type="button" disabled={bloqueado} onClick={() => atualizar(caso, () => VAZIO)}>
                Recomeçar passo a passo
              </button>
            )}
            {ativo < CASOS.length - 1 && est.final && (
              <button className="link lab-proximo" type="button" onClick={() => setAtivo(ativo + 1)}>
                Próximo cenário →
              </button>
            )}
          </footer>
        </article>
      </div>

      <div className="teste-nota-lab">
        <h4>E se a rede cair no meio?</h4>
        <p>
          Pix e registro das cotas não acontecem numa única operação. O servidor grava o pedido de emissão junto com a
          confirmação do pagamento e anota o hash <em>antes</em> de enviar. Se algo cair no meio, o worker confere na rede o
          que já foi feito antes de tentar de novo, e o contrato recusa o mesmo Pix duas vezes. Esse cenário é coberto pelos
          testes automatizados da API (reconciliação e reenvio).
        </p>
      </div>
    </div>
  );
}

function Veredito({ caso, final }: { caso: Caso; final: Conferencia & { ms: number } }) {
  const { cob, linha, passou } = final;
  const emissoesOk = linha.resumo.emissoes_confirmadas === caso.emissoes;
  const estadoOk = cob.estado === caso.estadoFinal;
  return (
    <div className={`veredito ${passou ? "ok" : "erro"}`}>
      <p className="veredito-titulo">
        {passou ? "✓ Resultado esperado" : "✗ Resultado diferente do esperado"} <span>· {segundos(final.ms)} no total</span>
      </p>
      <ul className="checagens">
        <li className={emissoesOk ? "ok" : "erro"}>
          <span>Emissões confirmadas na rede</span>
          <b>
            {linha.resumo.emissoes_confirmadas} <small>(esperado {caso.emissoes})</small>
          </b>
        </li>
        <li className={estadoOk ? "ok" : "erro"}>
          <span>Estado final da cobrança</span>
          <b className="mono">
            {cob.estado} {!estadoOk && <small>(esperado {caso.estadoFinal})</small>}
          </b>
        </li>
        <li>
          <span>Avisos autênticos aceitos</span>
          <b>{linha.resumo.avisos_aceitos}</b>
        </li>
      </ul>

      <p className="saida-rotulo">O que a pessoa vê no app</p>
      <p className="veredito-msg">“{cob.mensagem}”</p>

      <p className="saida-rotulo">Linha do tempo registrada pela API</p>
      <ol className="linha-tempo">
        {linha.eventos.map((ev, i) => (
          <li key={i}>
            <span className="mono">+{segundos(ev.ms_desde_o_inicio)}</span>
            <span>{ROTULO_EVENTO[ev.evento] ?? ev.evento}</span>
            <span className="mono">{detalheEvento(ev)}</span>
          </li>
        ))}
      </ol>
      {(caso.cenario === "assinatura_falsa" || caso.cenario === "replay") && (
        <p className="veredito-nota">
          O aviso recusado não aparece aqui de propósito: só avisos autênticos entram no histórico da pessoa. Ele fica
          guardado na tabela de avisos rejeitados, para auditoria.
        </p>
      )}
      {cob.recibo?.comprovante_url && (
        <a className="link" href={cob.recibo.comprovante_url} target="_blank" rel="noreferrer">
          Ver a transação no explorador da rede →
        </a>
      )}
    </div>
  );
}
