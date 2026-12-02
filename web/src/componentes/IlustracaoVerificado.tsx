function CoinStack({ cx, base, n }: { cx: number; base: number; n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const y = base - i * 7;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={y} rx="16" ry="5" fill="#2fd75a" stroke="#0c0c0c" strokeWidth="1.6" />
            <rect x={cx - 16} y={y - 7} width="32" height="7" fill="#2fd75a" />
            <path d={`M${cx - 16} ${y - 7}v7M${cx + 16} ${y - 7}v7`} stroke="#0c0c0c" strokeWidth="1.6" />
            <ellipse cx={cx} cy={y - 7} rx="16" ry="5" fill="#5df886" stroke="#0c0c0c" strokeWidth="1.6" />
          </g>
        );
      })}
    </>
  );
}

export function IlustracaoVerificado() {
  return (
    <svg
      viewBox="0 0 320 214"
      role="img"
      aria-label="Pessoa deitada sobre uma pilha de dinheiro, abraçando moedas"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="170" cy="204" rx="140" ry="7" fill="rgba(0,0,0,.06)" />
      <path d="M40 132 L276 132 L300 114 L64 114 Z" fill="#fff" stroke="#0c0c0c" strokeWidth="2" />
      <path d="M276 132 L300 114 L300 180 L276 198 Z" fill="#f2f3f2" stroke="#0c0c0c" strokeWidth="2" />
      <rect x="40" y="132" width="236" height="66" fill="#fff" stroke="#0c0c0c" strokeWidth="2" />
      <path
        d="M40 148H276M40 164H276M40 180H276M276 148l24-18M276 164l24-18M276 180l24-18"
        stroke="#0c0c0c"
        strokeWidth="1.1"
        opacity=".45"
      />
      <path d="M150 132 L180 132 L204 114 L174 114 Z" fill="#e6e8e6" stroke="#0c0c0c" strokeWidth="2" />
      <rect x="150" y="132" width="30" height="66" fill="#e6e8e6" stroke="#0c0c0c" strokeWidth="2" />
      <path d="M174 108 L128 106" stroke="#0c0c0c" strokeWidth="15" />
      <path d="M128 106 L98 68" stroke="#0c0c0c" strokeWidth="11" />
      <path d="M136 108 L112 62" stroke="#0c0c0c" strokeWidth="11" />
      <ellipse cx="94" cy="62" rx="5" ry="8" transform="rotate(-35 94 62)" fill="#fff" stroke="#0c0c0c" strokeWidth="1.8" />
      <ellipse cx="110" cy="55" rx="5" ry="8" transform="rotate(-25 110 55)" fill="#fff" stroke="#0c0c0c" strokeWidth="1.8" />
      <CoinStack cx={292} base={124} n={3} />
      <CoinStack cx={262} base={126} n={6} />
      <path d="M166 113 C166 97 190 88 214 90 C228 92 232 105 224 113 Z" fill="#3cf06a" stroke="#0c0c0c" strokeWidth="2" />
      <path d="M212 98 Q232 112 252 104" fill="none" stroke="#0c0c0c" strokeWidth="8" />
      <path d="M212 98 Q232 112 252 104" fill="none" stroke="#fff" strokeWidth="4.5" />
      <path d="M218 94 Q236 88 250 84" fill="none" stroke="#0c0c0c" strokeWidth="8" />
      <path d="M218 94 Q236 88 250 84" fill="none" stroke="#fff" strokeWidth="4.5" />
      <path d="M210 76 Q203 88 209 96" fill="none" stroke="#111" strokeWidth="5" />
      <circle cx="224" cy="74" r="14" fill="#fff" stroke="#0c0c0c" strokeWidth="2" />
      <path d="M210 74 Q211 57 227 58 Q239 60 239 71 Q229 64 214 78 Z" fill="#111" />
      <circle cx="207" cy="63" r="6" fill="#111" />
      <circle cx="226" cy="76" r="4" fill="none" stroke="#0c0c0c" strokeWidth="1.5" />
      <circle cx="235" cy="75" r="4" fill="none" stroke="#0c0c0c" strokeWidth="1.5" />
      <path d="M230 75.5h1" stroke="#0c0c0c" strokeWidth="1.5" />
      <path d="M227 83 q4 3 8 0" fill="none" stroke="#0c0c0c" strokeWidth="1.5" />
      <path d="M282 62v10M277 67h10M60 96v8M56 100h8" stroke="#2fd75a" strokeWidth="2.2" />
    </svg>
  );
}
