const ETAPAS = ["Pix gerado", "Pagamento recebido", "Registrando suas cotas", "Cotas na sua conta"];

/** Barra de progresso da compra. `atual` vem da API (1 a 4). */
export function Etapas({ atual, falhou }: { atual: number; falhou?: boolean }) {
  return (
    <ol className="etapas" aria-label="Andamento">
      {ETAPAS.map((nome, i) => {
        const n = i + 1;
        const st = falhou && n === atual ? "falha" : n < atual || (n === 4 && atual === 4) ? "feita" : n === atual ? "atual" : "";
        return (
          <li key={nome} className={st} aria-current={n === atual ? "step" : undefined}>
            <span className="etapa-bolinha">{st === "feita" ? "✓" : st === "falha" ? "!" : n}</span>
            <span>{nome}</span>
          </li>
        );
      })}
    </ol>
  );
}
