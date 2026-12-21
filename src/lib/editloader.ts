/**
 * The live-site edit loader: a tiny inline script in the GitupcmsEdit component that only does something when
 * the URL (or localStorage) carries an edit token. The app URL is baked in at build time, never read from the URL.
 */

const env = (name: string) => process.env[name] || (import.meta as any).env?.[name] || undefined;
export const appUrl = () => (env("BETTER_AUTH_URL") || "http://localhost:4321").replace(/\/+$/, "");

export const EDIT_COMPONENT_PATH = "src/components/GitupcmsEdit.astro";

/** Source of the GitupcmsEdit.astro component a site gets: no markup, only the loader and the table style. */
export const editLoaderSource = (app = appUrl()) => `---
// Added by Gitupcms: loads the edit bar on the live site when an edit token is present, and styles tables in posts.
---
<script is:inline>
(() => {
  const KEY = "gitupcms-edit";
  const APP = ${JSON.stringify(app)};
  let url;
  try { url = new URL(location.href); } catch { url = null; }
  const incoming = url ? url.searchParams.get("gitupcms_edit") : null;
  if (incoming) {
    try { localStorage.setItem(KEY, incoming); } catch {}
    url.searchParams.delete("gitupcms_edit");
    history.replaceState(history.state, "", (url.pathname || "/") + url.search + url.hash);
  }
  let token = null;
  try { token = localStorage.getItem(KEY); } catch {}
  if (!token) return;
  const value = token.split(".")[0] || "";
  let payload = null;
  try {
    const b64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
    payload = JSON.parse(atob(b64));
  } catch {}
  if (!payload || typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp * 1000 <= Date.now()) {
    try { localStorage.removeItem(KEY); } catch {}
    return;
  }
  const lang = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
  const script = document.createElement("script");
  script.src = APP + "/edit-bar.js?lang=" + encodeURIComponent(lang);
  script.defer = true;
  document.head.appendChild(script);
})();
</script>
<style is:global>
  /* Tables written in the editor: borders where the site has no table style of its own (its own rules win). */
  @layer base {
    :where(.rich-text, .prose, [data-gitupcms-body], article) table { width: 100%; margin: 1.5em 0; border-collapse: collapse; }
    :where(.rich-text, .prose, [data-gitupcms-body], article) :is(th, td) { padding: 0.6em 0.8em; border: 1px solid rgb(128 128 128 / 0.35); text-align: left; vertical-align: top; }
    :where(.rich-text, .prose, [data-gitupcms-body], article) th { font-weight: 600; background: rgb(128 128 128 / 0.12); }
    :where(.rich-text, .prose, [data-gitupcms-body], article) thead:not(:has(th:not(:empty))) { display: none; }
  }
</style>
`;

/**
 * Adds the GitupcmsEdit import and tag to a layout that already mounts a Bridge component. Pure; returns null when
 * no Bridge import/tag is found, and the same source when GitupcmsEdit is already there.
 */
export const ensureEditLoader = (layoutSource: string): string | null => {
  if (layoutSource.includes("GitupcmsEdit")) return layoutSource;
  const bridgeImport = /^([ \t]*)import\s+(\w+)\s+from\s+(["'])((?:[^"']*\/)?)\w*Bridge\.astro\3([ \t]*;?[ \t]*)$/m.exec(layoutSource);
  if (!bridgeImport) return null;
  const bridgeName = bridgeImport[2];
  const tag = new RegExp(`^([ \\t]*)<${bridgeName}\\s*\\/>[ \\t]*$`, "m");
  if (!tag.test(layoutSource)) return null;
  const indent = bridgeImport[1];
  const quote = bridgeImport[3];
  const dir = bridgeImport[4] ?? "";
  const importLine = `${indent}import GitupcmsEdit from ${quote}${dir}GitupcmsEdit.astro${quote}`;
  const withImport = layoutSource.replace(bridgeImport[0], `${bridgeImport[0]}\n${importLine}`);
  return withImport.replace(tag, (line, tagIndent: string) => `${line}\n${tagIndent}<GitupcmsEdit />`);
};
