import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Porta 3000: é a origem que a API aceita por padrão (CORS_ORIGIN e WebAuthn).
// Páginas: a landing page de apresentação (/) e o app (/app/). /sobre/ mantém o tour e os testes de segurança anteriores.
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        landing: resolve(import.meta.dirname, "index.html"),
        app: resolve(import.meta.dirname, "app/index.html"),
        diagnostics: resolve(import.meta.dirname, "sobre/index.html"),
      },
    },
  },
});
