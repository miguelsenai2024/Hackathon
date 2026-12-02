import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Porta 3000: é a origem que a API aceita por padrão (CORS_ORIGIN e WebAuthn).
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
});
