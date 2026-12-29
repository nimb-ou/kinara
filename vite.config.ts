import preact from "@preact/preset-vite";
import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  plugins: [preact()],
  build: { target: "safari18", chunkSizeWarningLimit: 1600, assetsInlineLimit: 0 },
  worker: { format: "es" },
  server: { port: 5190, strictPort: true },
  preview: { port: 4190, strictPort: true },
});
