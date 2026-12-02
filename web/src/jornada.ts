import { useSyncExternalStore } from "react";

/**
 * Cronômetro da jornada inteira, do toque em "Começar" até o recibo na tela.
 * O servidor mede à parte o trecho "Pix criado → cota confirmada" (duracao_ms).
 */
type Estado = { inicio: number | null; fim: number | null };
let estado: Estado = { inicio: null, fim: null };
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

export const jornada = {
  iniciar() {
    estado = { inicio: Date.now(), fim: null };
    avisar();
  },
  /** Só começa se ainda não estiver rodando (ex.: entrou já logado e tocou em Investir). */
  garantirInicio() {
    if (estado.inicio === null || estado.fim !== null) jornada.iniciar();
  },
  parar() {
    if (estado.inicio !== null && estado.fim === null) {
      estado = { ...estado, fim: Date.now() };
      avisar();
    }
  },
  zerar() {
    estado = { inicio: null, fim: null };
    avisar();
  },
};

export function useJornada() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => estado,
  );
}
