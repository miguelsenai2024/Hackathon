import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Porta 3000: é a origem que a API aceita por padrão (CORS_ORIGIN e WebAuthn).
// Duas páginas: o app (/) e a landing page de apresentação (/sobre/).
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        app: resolve(import.meta.dirname, "index.html"),
        sobre: resolve(import.meta.dirname, "sobre/index.html"),
      },
    },
  },
});
