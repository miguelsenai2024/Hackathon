import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { api, type Carteira, type Cobranca, emModoLocal, ErroApi, type Movimento, type Resgate } from "../api";
import { brl, cotasTxt, encurtar, segundos } from "../formato";
import { linkContrato, linkTx, linkVerificacao, REDE } from "../rede";
import { Aviso } from "../componentes/Aviso";
import { type CartaoCarteira, CarteiraCartoes } from "../componentes/CarteiraCartoes";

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

const CHAVE_PASSKEY = "passkey-cadastrada";

function lerPasskeySalva() {
  try {
    return localStorage.getItem(CHAVE_PASSKEY) === "1";
  } catch {
    return false;
  }
}

function classeIconeMovimento(m: Movimento) {
  if (m.tipo === "RESGATE") return "out";
  if (m.estado === "EMISSAO_CONFIRMADA") return "fund";
  if (m.estado === "VENCIDA" || m.estado === "VALOR_DIVERGENTE" || m.estado === "EMISSAO_FALHOU") return "fail";
  return "pending";
}

function rotuloDia(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const diaD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diaHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  const diffDias = Math.round((diaHoje - diaD) / 86_400_000);
  if (diffDias === 0) return "HOJE";
  if (diffDias === 1) return "ONTEM";
  return d
    .toLocaleDateString("pt-BR", { day: "2-digit", month: "long" })
    .replace(" de ", " ")
    .toUpperCase();
}

function dataCompleta(iso: string) {
  const s = new Date(iso).toLocaleString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function agruparPorDia(itens: Movimento[]) {
  const grupos: { rotulo: string; itens: Movimento[] }[] = [];
  for (const m of itens) {
    const rotulo = rotuloDia(m.quando);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.rotulo === rotulo) ultimo.itens.push(m);
    else grupos.push({ rotulo, itens: [m] });
  }
  return grupos;
}

function IconeMovimento({ saida }: { saida: boolean }) {
  return saida ? (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  ) : (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M14 7h7v7" />
    </svg>
  );
}

/* Moedas da carteira. `reais` = quantos R$ vale 1 unidade da moeda.
   Cotação fixa de demonstração: o backend só opera em BRL. */
const MOEDAS: {
  id: string;
  reais: number;
  bandeira: CartaoCarteira["bandeira"];
  tema: CartaoCarteira["tema"];
}[] = [
  { id: "BRL", reais: 1, bandeira: "visa", tema: "lima" },
  { id: "USD", reais: 5.4, bandeira: "mastercard", tema: "grafite" },
];

/* =====================================================================
   Top dark area of Home:
   - Single Gear icon (Configurações / Bastidores)
   - Carteira com cartões de moeda: disponível para investir + cotas compradas
   - Dual action buttons: "Investir" and "Resgatar"
   ===================================================================== */
export function InicioTopo({
  ativo,
  carteira,
  aoInvestir,
  aoResgatar,
  aoAbrirConfig,
}: {
  ativo: boolean;
  carteira: Carteira | null;
  aoInvestir: () => void;
  aoResgatar: () => void;
  aoAbrirConfig: () => void;
}) {
  const podeResgatar = !!carteira && carteira.cotas_disponiveis_para_resgate > 0;
  const [ordem, setOrdem] = useState(() => MOEDAS.map((m) => m.id));
  // Quanto ainda dá para investir hoje (limite diário do backend), em reais.
  const disponivelBrl = carteira ? carteira.limites_hoje.investimento.disponivel_centavos / 100 : null;

  return (
    <section
      className={`dash ${ativo ? "live" : ""}`}
      aria-label="Nexus Bank"
      aria-hidden={!ativo}
      {...(!ativo ? { inert: true } : {})}
    >
      <header className="dash-head">
        <h1>Nexus Bank</h1>
        <div className="tools">
          <button className="icon-btn" type="button" aria-label="Configurações e bastidores" onClick={aoAbrirConfig}>
            <svg
              width="21"
              height="21"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
        </div>
      </header>

      {/* Cartões: um por moeda; clicar no cartão de trás troca a moeda atual */}
      <CarteiraCartoes
        cartoes={MOEDAS.map((m) => ({
          id: m.id,
          moeda: m.id,
          bandeira: m.bandeira,
          tema: m.tema,
          valor: disponivelBrl == null ? null : disponivelBrl / m.reais,
        }))}
        ordem={ordem}
        aoEscolher={(id) => setOrdem((o) => [id, ...o.filter((x) => x !== id)])}
      />
      <p className="cartoes-cotas">
        {carteira ? (
          <>
            <strong>{carteira.cotas}</strong> {carteira.cotas === 1 ? "cota comprada" : "cotas compradas"}
          </>
        ) : (
          " "
        )}
      </p>

      {/* Botões Investir e Resgatar */}
      <div className="dash-actions">
        <div className="wallet">
          <button type="button" aria-label="Investir" onClick={aoInvestir} disabled={!carteira}>
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3" />
              <path d="M3 6v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1" />
              <path d="M21 12h-4a2 2 0 0 0 0 4h4z" />
            </svg>
          </button>
          <span>Investir</span>
        </div>

        <div className={`wallet ${!podeResgatar ? "disabled" : ""}`}>
          <button type="button" aria-label="Resgatar" onClick={aoResgatar} disabled={!podeResgatar}>
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14" />
              <path d="m19 12-7 7-7-7" />
            </svg>
          </button>
          <span>Resgatar</span>
        </div>
      </div>
    </section>
  );
}

/* =====================================================================
   Bottom white sheet of Home: Minimalist history grouped by date
   ===================================================================== */
type FiltroTipo = "TODOS" | "INVESTIMENTO" | "RESGATE";

export function InicioHistorico({
  ativo,
  carteira,
  erro,
  carregando,
  destacarPrimeiro,
  aoRecarregar,
  aoSelecionarMovimento,
}: {
  ativo: boolean;
  carteira: Carteira | null;
  erro: string;
  carregando: boolean;
  destacarPrimeiro: boolean;
  aoRecarregar: () => void;
  aoSelecionarMovimento: (m: Movimento) => void;
}) {
  const [filtro, setFiltro] = useState<FiltroTipo>("TODOS");

  const alternarFiltro = () => {
    setFiltro((f) => (f === "TODOS" ? "INVESTIMENTO" : f === "INVESTIMENTO" ? "RESGATE" : "TODOS"));
  };

  const historico = (carteira?.historico ?? []).filter((m) => filtro === "TODOS" || m.tipo === filtro);
  const grupos = agruparPorDia(historico);
  const primeiroId = carteira?.historico[0]?.id;

  return (
    <div
      className={`panel dash-list ${ativo ? "live" : ""}`}
      aria-hidden={!ativo}
      {...(!ativo ? { inert: true } : {})}
    >
      <div className="sheet-grab" aria-hidden="true" />
      <div className="dl-head">
        <h3>Histórico</h3>
        <div className="dl-filter-wrap">
          {filtro !== "TODOS" && (
            <span className="dl-filter-pill">{filtro === "INVESTIMENTO" ? "Aportes" : "Resgates"}</span>
          )}
          <button
            className="filter-btn"
            type="button"
            aria-label="Filtrar movimentações"
            title="Filtrar movimentações"
            onClick={alternarFiltro}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
          </button>
        </div>
      </div>

      {erro ? (
        <div style={{ marginTop: 12 }}>
          <Aviso tipo="erro">{erro}</Aviso>
          <button className="btn btn-primary" type="button" style={{ marginTop: 12 }} onClick={aoRecarregar}>
            Tentar de novo
          </button>
        </div>
      ) : carregando && !carteira ? (
        <div className="wait-box">
          <span className="spinner-lg" aria-hidden="true" />
          <span>Carregando sua conta…</span>
        </div>
      ) : grupos.length === 0 ? (
        <p className="empty-history">
          {filtro === "TODOS"
            ? "Nada por aqui ainda. Toque em Investir para adquirir sua primeira cota."
            : "Nenhuma movimentação encontrada para este filtro."}
        </p>
      ) : (
        <div className="tx-groups">
          {grupos.map((g) => (
            <div key={g.rotulo} className="tx-group">
              <p className="tx-group-date">{g.rotulo}</p>
              <ul className="tx-list">
                {g.itens.map((m) => {
                  const saida = m.tipo === "RESGATE";
                  const cls = classeIconeMovimento(m);
                  // Só o que foi confirmado na rede entra no saldo; o resto aparece com o status e valor apagado.
                  const efetivado = m.estado === "EMISSAO_CONFIRMADA" || m.estado === "CONFIRMADO";
                  const categoria =
                    `${saida ? "Resgate" : "Aporte"} · ${cotasTxt(m.cotas)}` +
                    (efetivado ? "" : ` · ${ESTADOS[m.estado] ?? m.estado}`);
                  return (
                    <li key={m.id} className={`tx ${destacarPrimeiro && m.id === primeiroId ? "fresh" : ""}`}>
                      <button className="tx-btn" type="button" onClick={() => aoSelecionarMovimento(m)}>
                        <span className={`ic ${cls}`} aria-hidden="true">
                          <IconeMovimento saida={saida} />
                        </span>
                        <span className="tt">
                          <strong>Fundo Glina Demo</strong>
                          <small>{categoria}</small>
                        </span>
                        <span className={`val ${saida ? "out" : "in"}${efetivado ? "" : " pendente"}`}>
                          {efetivado ? (saida ? "-" : "+") : ""}
                          {brl(m.valor_centavos)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* =====================================================================
   Modal de Detalhes da Transação (ao clicar em um item do histórico)
   ===================================================================== */
export function ModalDetalheMovimento({
  movimento,
  podeResgatar,
  aoFechar,
  aoRepetir,
  aoConferirNaRede,
}: {
  movimento: Movimento;
  podeResgatar: boolean;
  aoFechar: () => void;
  aoRepetir: (m: Movimento) => void;
  aoConferirNaRede: (txid: string, txHash: string) => void;
}) {
  const [cobranca, setCobranca] = useState<Cobranca | null>(null);
  const [resgate, setResgate] = useState<Resgate | null>(null);
  const [qrUrl, setQrUrl] = useState<string>();
  const [copiado, setCopiado] = useState<null | "id" | "share">(null);

  const saida = movimento.tipo === "RESGATE";
  const cls = classeIconeMovimento(movimento);
  const statusTexto = ESTADOS[movimento.estado] ?? movimento.estado;
  const statusOk = movimento.estado === "EMISSAO_CONFIRMADA" || movimento.estado === "CONFIRMADO";
  const statusFalha =
    movimento.estado === "VENCIDA" ||
    movimento.estado === "VALOR_DIVERGENTE" ||
    movimento.estado === "EMISSAO_FALHOU" ||
    movimento.estado === "FALHOU" ||
    movimento.estado === "EXPIRADO";

  // Enriquece com detalhes extras do backend sem bloquear a abertura
  useEffect(() => {
    let ativo = true;
    if (movimento.tipo === "INVESTIMENTO") {
      api
        .cobranca(movimento.id)
        .then((c) => ativo && setCobranca(c))
        .catch(() => {});
    } else {
      api
        .resgate(movimento.id)
        .then((r) => ativo && setResgate(r))
        .catch(() => {});
    }
    return () => {
      ativo = false;
    };
  }, [movimento.id, movimento.tipo]);

  const txHash = movimento.tx_hash ?? cobranca?.recibo?.tx_hash ?? resgate?.recibo?.tx_hash ?? null;
  const comprovanteUrl = cobranca?.recibo?.comprovante_url ?? resgate?.recibo?.comprovante_url ?? (txHash ? linkTx(txHash) : null);
  const linkPublico = !saida && txHash ? linkVerificacao(movimento.id, txHash) : null;

  useEffect(() => {
    if (!linkPublico) {
      setQrUrl(undefined);
      return;
    }
    QRCode.toDataURL(linkPublico, { margin: 1, width: 200, color: { dark: "#0c0c0c", light: "#ffffff" } })
      .then(setQrUrl)
      .catch(() => setQrUrl(undefined));
  }, [linkPublico]);

  const copiar = async (texto: string, qual: "id" | "share") => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(qual);
      setTimeout(() => setCopiado(null), 1600);
    } catch {
      /* sem clipboard */
    }
  };

  const compartilhar = async () => {
    const resumo =
      `${saida ? "Resgate" : "Aporte"} de ${brl(movimento.valor_centavos)} (${cotasTxt(movimento.cotas)}) no Fundo Glina Demo` +
      (linkPublico ? ` · Confira na rede: ${linkPublico}` : ` · Operação #${movimento.id}`);
    if (navigator.share) {
      try {
        await navigator.share({ title: "Comprovante · Fundo Glina Demo", text: resumo, url: linkPublico ?? undefined });
        return;
      } catch {
        /* cancelado */
      }
    }
    await copiar(resumo, "share");
  };

  const abrirVerificacao = () => {
    if (!saida && txHash) {
      aoConferirNaRede(movimento.id, txHash);
    } else if (comprovanteUrl) {
      window.open(comprovanteUrl, "_blank", "noreferrer");
    } else {
      void copiar(movimento.id, "id");
    }
  };

  const podeRepetir = !saida || podeResgatar;

  return (
    <div className="tx-modal-backdrop" onClick={aoFechar}>
      <div
        className="tx-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes da movimentação"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tx-modal-head">
          <div className="tx-modal-brand">
            <span className={`tx-modal-icon ${cls}`} aria-hidden="true">
              <IconeMovimento saida={saida} />
            </span>
            <div>
              <strong>Fundo Glina Demo</strong>
              <small>{saida ? "Resgate" : "Aporte"}</small>
            </div>
          </div>
          <button className="tx-modal-close" type="button" aria-label="Fechar" onClick={aoFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className={`tx-modal-amt ${saida ? "out" : "in"}`}>
          {saida ? "-" : "+"}
          {brl(movimento.valor_centavos)}
        </div>
        <p className="tx-modal-date">{dataCompleta(movimento.quando)}</p>

        <div className="tx-modal-actions">
          <button
            className="tx-action-tile"
            type="button"
            disabled={!podeRepetir}
            onClick={() => aoRepetir(movimento)}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="m17 2 4 4-4 4" />
              <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
              <path d="m7 22-4-4 4-4" />
              <path d="M21 13v1a4 4 0 0 1-4 4H3" />
            </svg>
            <span>Repetir</span>
          </button>

          <button className="tx-action-tile" type="button" onClick={abrirVerificacao}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6l-7-3Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{txHash ? "Conferir" : copiado === "id" ? "Copiado" : "Copiar ID"}</span>
          </button>

          <button
            className={`tx-action-tile ${copiado === "share" ? "ok" : ""}`}
            type="button"
            onClick={() => void compartilhar()}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
            </svg>
            <span>{copiado === "share" ? "Copiado" : "Compartilhar"}</span>
          </button>
        </div>

        <h4 className="tx-modal-section-title">Detalhes</h4>
        <div className="tx-detail-rows">
          <div className="tx-detail-row">
            <span>Fundo</span>
            <span>Fundo Glina Demo</span>
          </div>
          <div className="tx-detail-row">
            <span>Tipo de operação</span>
            <span>{saida ? "Resgate via Pix" : "Aporte via Pix"}</span>
          </div>
          <div className="tx-detail-row">
            <span>Quantidade</span>
            <span>{cotasTxt(movimento.cotas)}</span>
          </div>
          <div className="tx-detail-row">
            <span>Número da operação</span>
            <button
              className="tx-detail-copy"
              type="button"
              title="Copiar ID completo"
              onClick={() => void copiar(movimento.id, "id")}
            >
              {copiado === "id" ? "Copiado!" : `#${encurtar(movimento.id, 6, 4)}`}
            </button>
          </div>
          <div className="tx-detail-row">
            <span>Status</span>
            <span className={statusOk ? "tx-status-ok" : statusFalha ? "tx-status-fail" : ""}>{statusTexto}</span>
          </div>
          {cobranca?.duracao_ms != null && (
            <div className="tx-detail-row">
              <span>Do Pix à cota</span>
              <span>{segundos(cobranca.duracao_ms)}</span>
            </div>
          )}
        </div>

        {/* Cartão visual escuro no rodapé (prova on-chain / rede) */}
        <div className="tx-chain-card">
          <div className="tx-chain-info">
            <strong>{txHash ? "Recibo verificável na rede" : statusTexto}</strong>
            <small>
              {txHash
                ? `Hash ${encurtar(txHash, 8, 6)} gravado de forma imutável.`
                : emModoLocal()
                  ? "Demo simulada no navegador: nada foi gravado na blockchain."
                  : "Operação registrada na conta de custódia do Fundo Glina Demo."}
            </small>
          </div>
          {qrUrl && (
            <div className="tx-chain-qr">
              <img src={qrUrl} alt="QR de conferência na rede" />
            </div>
          )}
        </div>

        {!emModoLocal() && (
        <div className="tx-chain-caption">
          <span>Contrato {encurtar(REDE.contrato, 8, 6)} · {REDE.nome}</span>
          {comprovanteUrl ? (
            <a href={comprovanteUrl} target="_blank" rel="noreferrer">
              Ver transação ↗
            </a>
          ) : (
            <a href={linkContrato()} target="_blank" rel="noreferrer">
              Contrato ↗
            </a>
          )}
        </div>
        )}
      </div>
    </div>
  );
}

/* =====================================================================
   Configurações Drawer (aberto pela engrenagem no topo)
   Contém: Bastidores, Transparência (Lastro), Ativar Biometria, Limites e Sair
   ===================================================================== */
export function DrawerConfig({
  carteira,
  aoFechar,
  aoAbrirBastidores,
  aoAbrirLastro,
  aoSair,
}: {
  carteira: Carteira | null;
  aoFechar: () => void;
  aoAbrirBastidores: () => void;
  aoAbrirLastro: () => void;
  aoSair: () => void;
}) {
  const [bioMsg, setBioMsg] = useState("");
  const [bioErro, setBioErro] = useState("");
  const [ocupadoBio, setOcupadoBio] = useState(false);
  const [jaCadastrada, setJaCadastrada] = useState(lerPasskeySalva);
  const suportaBio = browserSupportsWebAuthn();

  const cadastrarBiometria = async () => {
    setBioErro("");
    setBioMsg("");
    setOcupadoBio(true);
    try {
      const { desafio_id, opcoes } = await api.opcoesCadastroPasskey();
      const resposta = await startRegistration({ optionsJSON: opcoes });
      const r = await api.cadastrarPasskey(desafio_id, resposta);
      try {
        localStorage.setItem(CHAVE_PASSKEY, "1");
      } catch {
        /* sem storage */
      }
      setJaCadastrada(true);
      setBioMsg(r.mensagem);
    } catch (e) {
      if ((e as Error).name !== "NotAllowedError") {
        setBioErro(e instanceof ErroApi ? e.message : "Não foi possível ativar agora.");
      }
    } finally {
      setOcupadoBio(false);
    }
  };

  return (
    <div className="config-backdrop" onClick={aoFechar}>
      <div
        className="config-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Configurações"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="config-handle" />
        <div className="config-head">
          <h3>Configurações</h3>
          <button className="config-close" type="button" aria-label="Fechar" onClick={aoFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {carteira && (
          <div className="config-email">
            Conectado como
            <strong>{carteira.email}</strong>
            <span style={{ display: "block", marginTop: 4, fontSize: 11.5 }}>
              Limite hoje: investir até {brl(carteira.limites_hoje.investimento.disponivel_centavos)} · resgatar até{" "}
              {brl(carteira.limites_hoje.resgate.disponivel_centavos)}
            </span>
          </div>
        )}

        <p className="config-group-label">Bastidores e auditoria</p>

        <button className="config-item" type="button" onClick={aoAbrirBastidores}>
          <span className="ci-ic green">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6l-7-3Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <span className="ci-tx">
            <strong>Bastidores: testes de segurança ao vivo</strong>
            <small>Simule webhooks duplicados, rajadas e ataques</small>
          </span>
          <span className="ci-arrow">→</span>
        </button>

        <button className="config-item" type="button" onClick={aoAbrirLastro}>
          <span className="ci-ic green">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4l2.5 2.5" />
            </svg>
          </span>
          <span className="ci-tx">
            <strong>Transparência: cada cota tem dinheiro por trás?</strong>
            <small>Prova de lastro ao vivo lida direto do contrato</small>
          </span>
          <span className="ci-arrow">→</span>
        </button>

        <p className="config-group-label">Segurança e conta</p>

        {suportaBio && (
          <button className="config-item" type="button" onClick={cadastrarBiometria} disabled={ocupadoBio}>
            <span className="ci-ic">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
                <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5c1.4 1.1 3.6 1.1 5 0" />
              </svg>
            </span>
            <span className="ci-tx">
              <strong>
                {ocupadoBio
                  ? "Ativando biometria…"
                  : jaCadastrada
                    ? "Biometria ativada (cadastrar outra)"
                    : "Ativar biometria"}
              </strong>
              <small>Use digital ou rosto para entrar sem código</small>
            </span>
            <span className="ci-arrow">→</span>
          </button>
        )}

        {bioMsg && <Aviso tipo="ok">{bioMsg}</Aviso>}
        {bioErro && <Aviso tipo="erro">{bioErro}</Aviso>}

        <button className="config-item danger" type="button" onClick={aoSair} style={{ marginTop: 8 }}>
          <span className="ci-ic red">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </span>
          <span className="ci-tx">
            <strong>Sair da conta</strong>
            <small>Encerrar sessão neste aparelho</small>
          </span>
        </button>
      </div>
    </div>
  );
}
