import type { ReactNode } from "react";

/** Camada técnica opcional: fechada por padrão para quem só quer investir. */
export function Detalhes({ titulo = "Detalhes técnicos", children }: { titulo?: string; children: ReactNode }) {
  return (
    <details className="detalhes">
      <summary>{titulo}</summary>
      <div className="detalhes-corpo">{children}</div>
    </details>
  );
}

export function Linha({ rotulo, children, mono }: { rotulo: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="linha">
      <span>{rotulo}</span>
      <span className={mono ? "mono" : undefined}>{children}</span>
    </div>
  );
}
