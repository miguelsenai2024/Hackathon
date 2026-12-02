import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { aquecer } from "./api";
import "./estilo.css";

aquecer();

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
