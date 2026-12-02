import { type CSSProperties, useMemo } from "react";

const CORES = ["#3cf06a", "#13a243", "#ffd23f", "#4c8dff", "#ff6fa8", "#ff9f1c", "#0c0c0c"];

type Peca = CSSProperties & Record<`--${string}`, string>;

/** Confetes que explodem a partir do selo de sucesso e caem com "gravidade". */
function Confete() {
  const pecas = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => {
        // Leque para cima e para os lados (evita a parte de baixo, onde fica o texto).
        const ang = (-170 + Math.random() * 160) * (Math.PI / 180);
        const dist = 70 + Math.random() * 110;
        const x = Math.cos(ang) * dist;
        const y = Math.sin(ang) * dist;
        const queda = 90 + Math.random() * 120;
        const forma = i % 3 === 0 ? "circulo" : i % 3 === 1 ? "fita" : "";
        const estilo: Peca = {
          "--x": `${x.toFixed(1)}px`,
          "--y": `${y.toFixed(1)}px`,
          "--x2": `${(x * 1.25 + (Math.random() - 0.5) * 40).toFixed(1)}px`,
          "--y2": `${(y + queda).toFixed(1)}px`,
          "--r": `${Math.round((Math.random() - 0.5) * 900)}deg`,
          "--cor": CORES[i % CORES.length],
          animationDelay: `${Math.round(Math.random() * 90)}ms`,
          animationDuration: `${1300 + Math.round(Math.random() * 700)}ms`,
        };
        return { forma, estilo };
      }),
    [],
  );

  return (
    <div className="confete" aria-hidden="true">
      {pecas.map((p, i) => (
        <i key={i} className={p.forma} style={p.estilo} />
      ))}
    </div>
  );
}

/**
 * Folha de sucesso que sobe por cima do fluxo assim que a compra é confirmada,
 * solta confetes do selo e desce sozinha depois de alguns segundos.
 */
export function SucessoCompra({
  fechando,
  duracaoMs,
  cotas,
  aoContinuar,
}: {
  fechando: boolean;
  duracaoMs: number;
  cotas: number;
  aoContinuar: () => void;
}) {
  return (
    <div
      className={`sucesso${fechando ? " fechando" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sucessoTitulo"
      style={{ "--auto": `${duracaoMs}ms` } as CSSProperties}
    >
      <div className="sucesso-fundo" onClick={aoContinuar} />
      <div className="sucesso-folha">
        <div className="sucesso-selo">
          <span className="sucesso-halo" />
          <span className="sucesso-check">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
              <path d="M5.5 12.5l4.2 4.2 8.8-9.2" pathLength={1} />
            </svg>
          </span>
          <Confete />
        </div>

        <h2 id="sucessoTitulo">Sucesso!</h2>
        <p>
          Seu investimento foi confirmado e suas {cotas} {cotas === 1 ? "cota já está" : "cotas já estão"} na sua
          conta.
        </p>

        <button className="btn btn-primary sucesso-btn" type="button" onClick={aoContinuar}>
          <span className="sucesso-progresso" aria-hidden="true" />
          <span>Ver recibo</span>
        </button>
      </div>
    </div>
  );
}
