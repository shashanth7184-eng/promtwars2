import { defineConfig } from "vite";

export default defineConfig({
<<<<<<< HEAD
  base: "/resqnet-ai/",
  server: { port: 5173, host: true },
  preview: { port: 5173, host: true },
  build: { outDir: "dist/resqnet-ai", sourcemap: false },
=======
  server: { port: 5173, host: true },
  preview: { port: 5173, host: true },
  build: { outDir: "dist", sourcemap: false },
>>>>>>> b425c983e2eec9f92d8d8260eeba25f3d1854046
});
