import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { aquecer } from "../api";
import { Sobre } from "./Sobre";
import "./sobre.css";

// Links antigos apontavam o app para a raiz (/?verificar=…&tx=…, /?lastro=1), inclusive os QR Codes
// de recibos já emitidos. Eles continuam funcionando: vão direto para o app em /app/.
const q = new URLSearchParams(location.search);
if (q.has("verificar") || q.has("lastro")) location.replace("/app/" + location.search);

aquecer();

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <Sobre />
  </StrictMode>,
);
