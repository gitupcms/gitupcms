/**
 * A sitemap without a new dependency: a small Astro integration Gitupcms Marketing adds to the site. After `astro build`
 * it lists every built page (less the ones set to noindex or draft in page settings) in sitemap-index.xml and
 * sitemap-0.xml, the files @astrojs/sitemap makes. A package.json edit would break the site's lockfile install.
 */
import { addIntegration } from "../configedit.ts";

export const SITEMAP_FILE = "src/components/gitupcms/sitemap.mjs";
const IMPORT = `import gitupcmsSitemap from "./${SITEMAP_FILE}";`;

export const SITEMAP_SOURCE = `// Sitemap of every built page, added by Gitupcms Marketing (Gitupcms). Pages set to noindex or draft in
// src/content/page-settings.json are left out. Needs \`site\` in astro.config.
import { readFileSync, writeFileSync } from "node:fs";

const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export default function gitupcmsSitemap() {
  let site = "";
  let base = "/";
  return {
    name: "gitupcms-sitemap",
    hooks: {
      "astro:config:done": ({ config }) => {
        site = config.site ?? "";
        base = config.base ?? "/";
      },
      "astro:build:done": ({ dir, pages, logger }) => {
        if (!site) return logger.warn("Set \`site\` in astro.config to get a sitemap.");
        let settings = {};
        try {
          settings = JSON.parse(readFileSync(new URL("../../content/page-settings.json", import.meta.url), "utf8"));
        } catch {}
        const norm = (p) => "/" + p.replace(/^\\/+|\\/+$/g, "");
        const hidden = new Set(Object.entries(settings).filter(([, s]) => s?.seo?.noindex || s?.draft).map(([route]) => norm(route)));
        const root = new URL(base.endsWith("/") ? base : base + "/", site);
        const urls = pages
          .map((p) => p.pathname)
          .filter((p) => !/(^|\\/)404\\/?$/.test(p) && !hidden.has(norm(p)))
          .map((p) => new URL(p, root).href);
        const now = new Date().toISOString();
        writeFileSync(new URL("sitemap-0.xml", dir), \`<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n\${urls.map((u) => \`<url><loc>\${xml(u)}</loc><lastmod>\${now}</lastmod></url>\`).join("\\n")}\\n</urlset>\\n\`);
        writeFileSync(new URL("sitemap-index.xml", dir), \`<?xml version="1.0" encoding="UTF-8"?>\\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>\${xml(new URL("sitemap-0.xml", root).href)}</loc></sitemap></sitemapindex>\\n\`);
        logger.info(\`Sitemap: \${urls.length} pages.\`);
      },
    },
  };
}
`;

/** Is a sitemap integration (ours or @astrojs/sitemap) in astro.config? */
export const hasSitemap = (config: string) => config.includes(SITEMAP_FILE) || /@astrojs\/sitemap/.test(config);
/** astro.config with our sitemap integration; throws without defineConfig({ … }). */
export const addSitemap = (config: string) => {
  if (hasSitemap(config)) return config;
  const out = addIntegration(config, "gitupcmsSitemap()", IMPORT);
  if (!out) throw new Error("Could not find defineConfig({ ... }) in astro.config.");
  return out;
};
/** astro.config without it again (undo). */
export const removeSitemap = (config: string) =>
  config
    .replace(`${IMPORT}\n`, "")
    .replace(/gitupcmsSitemap\(\),\s*/, "")
    .replace(/,\s*gitupcmsSitemap\(\)/, "")
    .replace(/\s*integrations:\s*\[gitupcmsSitemap\(\)\],?/, "")
    .replace("gitupcmsSitemap()", "");
