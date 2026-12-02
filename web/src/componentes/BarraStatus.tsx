import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useJornada } from "../jornada";
import { segundos } from "../formato";

function horaAtual() {
  const d = new Date();
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Quem decide se o cronômetro aparece na Dynamic Island (ex.: fluxo Investir com Pix gerado). */
let ilhaVisivel = false;
const ouvintesIlha = new Set<() => void>();
export const ilha = {
  mostrar(v: boolean) {
    if (ilhaVisivel === v) return;
    ilhaVisivel = v;
    ouvintesIlha.forEach((f) => f());
  },
};
function useIlhaVisivel() {
  return useSyncExternalStore(
    (f) => {
      ouvintesIlha.add(f);
      return () => ouvintesIlha.delete(f);
    },
    () => ilhaVisivel,
  );
}

/** Folga mínima entre a ilha expandida e o relógio / ícones da barra de status. */
const FOLGA = 8;
/** Largura desejada da ilha com a atividade ao vivo (limitada pelo espaço livre). */
const LARGURA_ATIVA = 172;

function DynamicIsland({ limite }: { limite: number }) {
  const visivel = useIlhaVisivel();
  const { inicio, fim } = useJornada();
  const [agora, setAgora] = useState(Date.now());
  const ativa = visivel && inicio !== null;

  useEffect(() => {
    if (!ativa || fim !== null) return;
    const t = setInterval(() => setAgora(Date.now()), 100);
    return () => clearInterval(t);
  }, [ativa, fim]);

  const ms = inicio === null ? 0 : Math.max(0, (fim ?? agora) - inicio);
  const estourou = ms > 60_000;
  const largura = ativa ? Math.min(LARGURA_ATIVA, limite) : 122;

  return (
    <div
      className={`island${ativa ? " ativa" : ""}${fim ? " parada" : ""}${estourou ? " estourou" : ""}`}
      style={{ width: largura }}
      role={ativa ? "timer" : undefined}
      aria-label={ativa ? `Cronômetro da jornada: ${segundos(ms)} de 60 s` : undefined}
      aria-hidden={ativa ? undefined : true}
    >
      <span className="ilha-esq" aria-hidden="true">
        {fim ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
          </svg>
        ) : (
          <i className="ilha-ponto" />
        )}
      </span>
      <span className="ilha-dir" aria-hidden="true">
        {segundos(ms)}
      </span>
    </div>
  );
}

export function BarraStatus() {
  const [hora, setHora] = useState(horaAtual);
  const relogioRef = useRef<HTMLSpanElement>(null);
  const iconesRef = useRef<HTMLSpanElement>(null);
  const [limite, setLimite] = useState(LARGURA_ATIVA);

  useEffect(() => {
    const id = setInterval(() => setHora(horaAtual()), 1000);
    return () => clearInterval(id);
  }, []);

  // Mede o espaço livre entre o relógio e os ícones para a ilha nunca invadir nenhum deles.
  useLayoutEffect(() => {
    const relogio = relogioRef.current;
    const icones = iconesRef.current;
    const barra = relogio?.parentElement;
    if (!relogio || !icones || !barra) return;
    const medir = () => {
      const b = barra.getBoundingClientRect();
      const centro = b.left + b.width / 2;
      const r = relogio.getBoundingClientRect();
      const i = icones.getBoundingClientRect();
      const meia = Math.min(centro - r.right, i.left - centro) - FOLGA;
      setLimite(Math.max(122, Math.floor(meia * 2)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(relogio);
    ro.observe(icones);
    ro.observe(barra);
    document.fonts?.ready.then(medir);
    return () => ro.disconnect();
  }, []);

  return (
    <>
      <DynamicIsland limite={limite} />
      <div className="status" aria-hidden="true">
        <span ref={relogioRef}>{hora}</span>
        <span className="icons" ref={iconesRef}>
          <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
            <rect x="0" y="8" width="3" height="4" rx="1" />
            <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
            <rect x="10" y="3" width="3" height="9" rx="1" />
            <rect x="15" y="0" width="3" height="12" rx="1" />
          </svg>
          <svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor">
            <path d="M8.5 2.4c2.4 0 4.6.9 6.3 2.5l1.2-1.3A10.6 10.6 0 0 0 8.5.6 10.6 10.6 0 0 0 1 3.6l1.2 1.3a9 9 0 0 1 6.3-2.5Zm0 3.5c1.4 0 2.8.5 3.8 1.5l1.2-1.3a7.2 7.2 0 0 0-10 0l1.2 1.3c1-1 2.4-1.5 3.8-1.5Zm0 3.4c.5 0 1 .2 1.4.6L8.5 11.8 7.1 9.9c.4-.4.9-.6 1.4-.6Z" />
          </svg>
          <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
            <rect x=".5" y=".5" width="23" height="12" rx="3.5" stroke="currentColor" strokeOpacity=".4" />
            <rect x="2" y="2" width="20" height="9" rx="2" fill="currentColor" />
            <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" fillOpacity=".45" />
          </svg>
        </span>
      </div>
    </>
  );
}
