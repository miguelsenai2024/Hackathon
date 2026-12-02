import type { ReactNode } from "react";

/** Camada técnica opcional: fechada por padrão para quem só quer investir. */
export function Detalhes({ titulo = "Detalhes técnicos", children }: { titulo?: string; children: ReactNode }) {
  return (
    <details
      className="detalhes"
      onToggle={(e) => {
        const el = e.currentTarget;
        if (!el.open) return;
        requestAnimationFrame(() => {
          let pai = el.parentElement;
          while (pai && !/(auto|scroll)/.test(getComputedStyle(pai).overflowY)) pai = pai.parentElement;
          if (!pai) return;
          const falta = el.getBoundingClientRect().bottom - pai.getBoundingClientRect().bottom + 16;
          if (falta > 0) pai.scrollBy({ top: falta, behavior: "smooth" });
        });
      }}
    >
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
