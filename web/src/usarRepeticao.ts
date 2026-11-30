import { useEffect, useRef } from "react";

/** Chama `fn` a cada `ms` enquanto `ativo`. Nunca sobrepõe duas chamadas. */
export function usarRepeticao(fn: () => Promise<unknown>, ativo: boolean, ms = 800) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const rodar = async () => {
      try {
        await ref.current();
      } catch {
        /* erro passageiro de rede: tenta de novo no próximo ciclo */
      }
      if (vivo) t = setTimeout(rodar, ms);
    };
    t = setTimeout(rodar, ms);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [ativo, ms]);
}
