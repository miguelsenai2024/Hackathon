import { type PointerEvent as ReactPointerEvent, useLayoutEffect, useRef } from "react";

/* =====================================================================
   Pilha de cartões: o da frente é o escolhido; o de trás aparece por
   cima e à direita. Clicar no de trás puxa ele e coloca na frente.
   ===================================================================== */

export type CartaoCarteira = {
  id: string;
  /** Valor na moeda do cartão (unidades, não centavos). null = carregando. */
  valor: number | null;
  moeda: string;
  bandeira: "visa" | "mastercard";
  tema: "lima" | "grafite";
};

const DX = 14; // quanto cada cartão de trás aparece à direita
const DY = 18; // quanto cada cartão de trás aparece acima

const posicao = (indice: number, total: number) => ({ x: indice * DX, y: (total - 1 - indice) * DY });
const translate = (p: { x: number; y: number }) => `translate(${p.x}px, ${p.y}px)`;

const formatar = (valor: number, moeda: string) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda }).format(valor);

function Bandeira({ tipo }: { tipo: CartaoCarteira["bandeira"] }) {
  if (tipo === "visa") return <span className="cc-visa">VISA</span>;
  return (
    <svg className="cc-master" width="40" height="25" viewBox="0 0 40 25" aria-label="Mastercard">
      <circle cx="12.5" cy="12.5" r="12.5" fill="#eb001b" />
      <circle cx="27.5" cy="12.5" r="12.5" fill="#f79e1b" fillOpacity="0.92" />
    </svg>
  );
}

function Chip() {
  return (
    <svg className="cc-chip" width="40" height="31" viewBox="0 0 40 31" aria-hidden="true">
      <rect width="40" height="31" rx="7" fill="#0c0c0c" />
      <path
        d="M0 10.5h11.5M0 20.5h11.5M28.5 10.5H40M28.5 20.5H40M11.5 0v31M28.5 0v31M11.5 15.5h17"
        stroke="currentColor"
        strokeWidth="2.2"
        fill="none"
      />
    </svg>
  );
}

export function CarteiraCartoes({
  cartoes,
  ordem,
  aoEscolher,
}: {
  cartoes: CartaoCarteira[];
  /** Ids dos cartões, da frente para trás. */
  ordem: string[];
  aoEscolher: (id: string) => void;
}) {
  const total = ordem.length;
  const els = useRef(new Map<string, HTMLButtonElement>());
  const ordemAntes = useRef(ordem);

  // O cartão escolhido sai por trás (para cima e para a direita) e volta pela frente.
  useLayoutEffect(() => {
    const antes = ordemAntes.current;
    ordemAntes.current = ordem;
    const id = ordem[0];
    const de = antes.indexOf(id);
    const el = els.current.get(id);
    if (de <= 0 || !el?.animate) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const p = posicao(de, total);
    const fora = { x: p.x + 46, y: p.y - 34 };
    const zDe = total - de;
    el.animate(
      [
        { transform: translate(p), zIndex: zDe, easing: "cubic-bezier(.25,.8,.3,1)" },
        { transform: `${translate(fora)} rotate(4deg)`, zIndex: zDe, offset: 0.45 },
        { transform: `${translate(fora)} rotate(4deg)`, zIndex: total + 1, offset: 0.46, easing: "cubic-bezier(.5,0,.2,1)" },
        { transform: translate(posicao(0, total)), zIndex: total + 1 },
      ],
      { duration: 720 },
    );
  }, [ordem, total]);

  // Arrastar para qualquer lado puxa o cartão de trás para a frente.
  const arrastou = useRef(false);
  const iniciarArraste = (e: ReactPointerEvent) => {
    arrastou.current = false;
    const x = e.clientX;
    const soltar = (f: PointerEvent) => {
      removeEventListener("pointerup", soltar);
      removeEventListener("pointercancel", soltar);
      if (f.type !== "pointerup" || Math.abs(f.clientX - x) < 35 || total < 2) return;
      arrastou.current = true;
      aoEscolher(ordem[1]);
    };
    addEventListener("pointerup", soltar);
    addEventListener("pointercancel", soltar);
  };

  return (
    <div
      className="cartoes"
      onPointerDown={iniciarArraste}
      onDragStart={(e) => e.preventDefault()}
      role="radiogroup"
      aria-label="Escolher cartão"
      style={{ ["--dx" as string]: `${(total - 1) * DX}px`, ["--dy" as string]: `${(total - 1) * DY}px` }}
    >
      {cartoes.map((c) => {
        const i = ordem.indexOf(c.id);
        const frente = i === 0;
        return (
          <button
            key={c.id}
            ref={(el) => {
              if (el) els.current.set(c.id, el);
              else els.current.delete(c.id);
            }}
            type="button"
            role="radio"
            aria-checked={frente}
            aria-label={`Cartão ${c.bandeira === "visa" ? "Visa" : "Mastercard"} em ${c.moeda}`}
            className={`cartao ${c.tema} ${frente ? "frente" : "atras"}`}
            style={{
              ["--x" as string]: `${posicao(i, total).x}px`,
              ["--y" as string]: `${posicao(i, total).y}px`,
              zIndex: total - i,
            }}
            onClick={() => !frente && !arrastou.current && aoEscolher(c.id)}
          >
            <span className="cc-topo">
              <span className="cc-banco">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                  <path d="M4 20V4h16" />
                  <path d="M10 20v-6h6" />
                </svg>
                Nexus Bank
              </span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M8.5 9.5a4 4 0 0 1 0 5M12 7a8 8 0 0 1 0 10M15.5 4.5a12 12 0 0 1 0 15" />
              </svg>
            </span>

            <Chip />

            <span className="cc-base">
              <span className="cc-valor">
                <small>Disponível para investir</small>
                {c.valor == null ? "—" : formatar(c.valor, c.moeda)}
              </span>
              <Bandeira tipo={c.bandeira} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
