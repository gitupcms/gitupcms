import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import comments from "./src/plugins/comments/index.ts";

// bejamas:astro-fonts:start
/** @type {NonNullable<import("astro").AstroUserConfig["fonts"]>} */
// System fonts only (globals.css --font-sans): nothing to download.
const BEJAMAS_ASTRO_FONTS = [];
// bejamas:astro-fonts:end

export default defineConfig({
  fonts: BEJAMAS_ASTRO_FONTS,
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [react(), comments()],
  vite: {
    plugins: [tailwindcss()],
    ssr: { external: ["better-sqlite3"] },
  },
});
