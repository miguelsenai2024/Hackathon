import { useEffect, useState } from "react";
import { useJornada } from "../jornada";
import { segundos } from "../formato";

/** Selo fixo no topo: aparece quando a jornada começa e congela no recibo. */
export function Cronometro() {
  const { inicio, fim } = useJornada();
  const [agora, setAgora] = useState(Date.now());

  useEffect(() => {
    if (inicio === null || fim !== null) return;
    const t = setInterval(() => setAgora(Date.now()), 100);
    return () => clearInterval(t);
  }, [inicio, fim]);

  if (inicio === null) return null;
  const ms = (fim ?? agora) - inicio;
  const estourou = ms > 60_000;
  return (
    <div className={`cronometro ${fim ? "parado" : ""} ${estourou ? "estourou" : ""}`} role="timer" aria-live="off">
      <span className="cronometro-ponto" aria-hidden />
      <span className="cronometro-rotulo">{fim ? "Jornada concluída em" : "Cronômetro"}</span>
      <strong>{segundos(ms)}</strong>
      <span className="cronometro-meta">/ 60 s</span>
    </div>
  );
}
