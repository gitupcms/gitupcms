// Builds the comments embed (embed.ts + Tailwind) into public/comments/embed.js, one self-contained IIFE.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here("."),
  publicDir: false,
  plugins: [tailwindcss()],
  build: {
    outDir: here("../public/comments"),
    emptyOutDir: false,
    lib: { entry: here("embed.ts"), formats: ["iife"], name: "WuppyCommentsEmbed", fileName: () => "embed.js" },
  },
});
