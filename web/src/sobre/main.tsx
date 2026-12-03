import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { aquecer } from "../api";
import { Sobre } from "./Sobre";
import "./sobre.css";

aquecer();

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <Sobre />
  </StrictMode>,
);
