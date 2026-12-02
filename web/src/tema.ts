import { useSyncExternalStore } from "react";

/** Preferência de aparência: segue o sistema, ou força claro / escuro. Fica salva no aparelho. */
export type PreferenciaTema = "sistema" | "claro" | "escuro";

const CHAVE = "tema";
const consulta = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;

function lerSalvo(): PreferenciaTema {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === "claro" || v === "escuro" ? v : "sistema";
  } catch {
    return "sistema";
  }
}

let preferencia = lerSalvo();
let sistemaEscuro = !!consulta?.matches;
let estado = { preferencia, escuro: preferencia === "escuro" || (preferencia === "sistema" && sistemaEscuro) };
const ouvintes = new Set<() => void>();

function recalcular() {
  estado = { preferencia, escuro: preferencia === "escuro" || (preferencia === "sistema" && sistemaEscuro) };
  ouvintes.forEach((f) => f());
}

consulta?.addEventListener("change", (e) => {
  sistemaEscuro = e.matches;
  recalcular();
});

export const tema = {
  definir(p: PreferenciaTema) {
    preferencia = p;
    try {
      if (p === "sistema") localStorage.removeItem(CHAVE);
      else localStorage.setItem(CHAVE, p);
    } catch {
      /* sem storage */
    }
    recalcular();
  },
};

export function useTema() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => estado,
  );
}
