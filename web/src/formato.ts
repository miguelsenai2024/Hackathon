export const brl = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const cotasTxt = (n: number) => `${n} ${n === 1 ? "cota" : "cotas"}`;

/** 38.214 ms → "38,2 s" */
export const segundos = (ms: number) =>
  `${(ms / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export const encurtar = (s: string, ini = 10, fim = 8) => (s.length > ini + fim + 1 ? `${s.slice(0, ini)}…${s.slice(-fim)}` : s);
