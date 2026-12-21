// Builds the live-site edit bar (main.ts + state.ts) into ./edit-bar.js (served by pages/edit-bar.js.ts), one IIFE.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here(".."),
  publicDir: false,
  build: {
    outDir: here("."),
    emptyOutDir: false,
    target: "es2020",
    lib: { entry: here("main.ts"), formats: ["iife"], name: "GitupcmsEditBar", fileName: () => "edit-bar.js" },
  },
});
