// Builds renderer.ts into public/instant/renderer.js (one ES module) and copies the compiler's WASM next to it.
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const out = here("../public/instant");

export default defineConfig({
  root: here("."),
  publicDir: false,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "copy-wasm",
      closeBundle() {
        mkdirSync(out, { recursive: true });
        copyFileSync(here("../node_modules/@astrojs/compiler/dist/astro.wasm"), `${out}/astro.wasm`);
      },
    },
  ],
  build: {
    outDir: out,
    emptyOutDir: false,
    target: "es2022",
    lib: { entry: here("renderer.ts"), formats: ["es"], fileName: () => "renderer.js" },
  },
});
