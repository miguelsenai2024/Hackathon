import { type CSSProperties, useEffect, useState } from "react";

/** Quanto tempo a abertura fica parada na tela antes de descer. */
const EXIBIR_MS = 3000;
/** Duração da descida (igual ao CSS de .abertura.saindo). */
const SAIDA_MS = 850;

/* Linhas orgânicas do fundo (cruzam em cima, ondulam embaixo). */
const LINHAS = [
  "M40 -30 C120 110 200 210 262 258 S382 300 430 282",
  "M318 -30 C246 78 150 160 108 262 S18 424 -40 474",
  "M-40 548 C56 516 120 418 212 398 S342 360 410 322",
  "M-30 702 C78 662 140 560 240 540 S364 520 410 468",
  "M112 880 C158 770 256 704 300 640 S384 560 420 556",
];

const FRASE = ["Um banco para", "um amanhã", "melhor."];

/**
 * Tela de abertura: aparece toda vez que o site abre. As linhas verdes se desenham e ficam
 * "correndo", a frase sobe linha a linha e, depois de alguns segundos, a tela desce e revela o app.
 * Tocar (ou Esc) pula a espera.
 */
export function Abertura({ aoSair, aoTerminar }: { aoSair: () => void; aoTerminar: () => void }) {
  const [saindo, setSaindo] = useState(false);

  useEffect(() => {
    const reduzir = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setSaindo(true), reduzir ? 1200 : EXIBIR_MS);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") setSaindo(true);
    };
    addEventListener("keydown", tecla);
    return () => {
      clearTimeout(t);
      removeEventListener("keydown", tecla);
    };
  }, []);

  useEffect(() => {
    if (!saindo) return;
    aoSair();
    const t = setTimeout(aoTerminar, SAIDA_MS);
    return () => clearTimeout(t);
    // aoSair/aoTerminar vêm do App e só importam no momento da saída
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saindo]);

  return (
    <>
      <div className={`abertura-veu${saindo ? " saindo" : ""}`} aria-hidden="true" />
      <div className={`abertura${saindo ? " saindo" : ""}`} onClick={() => setSaindo(true)} role="presentation">
        <svg className="abertura-linhas" viewBox="0 0 366 820" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          {LINHAS.map((d, i) => (
            <g key={i} style={{ "--i": i } as CSSProperties}>
              <path className="traco" d={d} pathLength={1} />
              <path className="brilho" d={d} pathLength={1} />
            </g>
          ))}
        </svg>
  
        <h1 className="abertura-frase" aria-label={FRASE.join(" ")}>
          {FRASE.map((linha, i) => (
            <span key={linha} className="abertura-linha" aria-hidden="true">
              <span style={{ animationDelay: `${450 + i * 120}ms` }}>{linha}</span>
            </span>
          ))}
        </h1>
  
        <p className="abertura-marca" aria-hidden="true">
          Powered by Nexus
        </p>
      </div>
    </>
  );
}
