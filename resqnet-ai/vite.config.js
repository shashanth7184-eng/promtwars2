import { defineConfig } from "vite";

export default defineConfig({
  base: "/resqnet-ai/",
  server: { port: 5173, host: true },
  preview: { port: 5173, host: true },
  build: { outDir: "dist/resqnet-ai", sourcemap: false },
});
