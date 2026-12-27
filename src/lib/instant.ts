/**
 * Instant preview: the AI Editor renders the current page in the browser instead of on a preview server.
 * The renderer (instant/renderer.ts, built to /instant/renderer.js) runs in a sandboxed iframe with an opaque origin,
 * so the site's code can't reach the CMS's cookies or API; this side only feeds it the repo's source and gets HTML back.
 */
import { t } from "./i18n-react";
import { afterCommit } from "./instant-paths";

type Source = { sha: string; files: Record<string, string>; paths: string[] };
type Call = (req: unknown) => Promise<{ pathname: string; html: string }>;

// Runs inside the frame: loads the renderer from the posted code and answers one render at a time (it keeps per-render state).
const BOOT = `<script type="module">
let kit, queue = Promise.resolve();
onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      if (data.type === "boot") {
        kit = await import(URL.createObjectURL(new Blob([data.code], { type: "text/javascript" })));
        await kit.boot(data.wasm);
        parent.postMessage({ id: data.id, ok: true }, "*");
      } else parent.postMessage({ id: data.id, ok: true, value: await kit.render(data.req) }, "*");
    } catch (e) {
      console.error(e);
      parent.postMessage({ id: data.id, ok: false, error: String(e && e.message || e) }, "*");
    }
  });
};
</script>`;

let host: Promise<Call> | null = null;
const start = () =>
  (host ??= (async () => {
    const [code, wasm] = await Promise.all([
      fetch("/instant/renderer.js").then((r) => (r.ok ? r.text() : Promise.reject(new Error(t("visual.err.instantMissing"))))),
      fetch("/instant/astro.wasm").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(t("visual.err.instantMissing"))))),
    ]);
    const frame = document.createElement("iframe");
    frame.sandbox.add("allow-scripts");
    frame.hidden = true;
    frame.title = "Instant preview renderer";
    frame.srcdoc = BOOT;
    await new Promise((resolve) => ((frame.onload = resolve), document.body.append(frame)));
    const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
    let next = 0;
    addEventListener("message", (e) => {
      if (e.source !== frame.contentWindow) return;
      const p = pending.get(e.data?.id);
      if (!p) return;
      pending.delete(e.data.id);
      e.data.ok ? p.resolve(e.data.value) : p.reject(new Error(e.data.error));
    });
    const send = (msg: Record<string, unknown>, transfer: Transferable[] = []) =>
      new Promise<any>((resolve, reject) => {
        const id = next++;
        pending.set(id, { resolve, reject });
        frame.contentWindow!.postMessage({ ...msg, id }, "*", transfer);
      });
    await send({ type: "boot", code, wasm }, [wasm]);
    return (req: unknown) => send({ type: "render", req });
  })().catch((e) => ((host = null), Promise.reject(e))));

const sources = new Map<string, Promise<Source>>();
const loadSource = (api: string, fresh: boolean) => {
  if (fresh || !sources.has(api))
    sources.set(
      api,
      fetch(`${api}/visual/source`)
        .then(async (r) => ((await r.json()) as { data?: Source; error?: string }))
        .then((r) => r.data ?? Promise.reject(new Error(r.error ?? t("visual.err.siteFiles"))))
        .catch((e) => (sources.delete(api), Promise.reject(e))),
    );
  return sources.get(api)!;
};

/** Published files are the repo's now: the source read earlier would show the page as it was before them. */
export const instantPublished = (api: string, contents: Record<string, string>, saved: string[]) => {
  const source = sources.get(api);
  if (!source) return;
  const next = source.then((s) => afterCommit(s, contents, saved));
  next.catch(() => sources.delete(api));
  sources.set(api, next);
};

const fonts = new Map<string, Promise<string>>();
const fontData = (url: string) => {
  if (!fonts.has(url))
    fonts.set(
      url,
      fetch(url)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((b) => new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(b);
        }))
        .catch((e) => (fonts.delete(url), Promise.reject(e))),
    );
  return fonts.get(url)!;
};

/** Renders `pathname` with `overrides` (path -> content, e.g. an AI proposal) on top of the repo; `fresh` re-reads the repo. */
export const instantRender = async (api: string, pathname: string, overrides: Record<string, string>, fresh: boolean) => {
  const [call, source] = await Promise.all([start(), loadSource(api, fresh)]);
  const raw = `${location.origin}${api}/raw?path=`;
  const out = await call({
    pathname,
    files: { ...source.files, ...overrides },
    paths: [...new Set([...source.paths, ...Object.keys(overrides)])],
    raw,
  }).catch((e: Error) => {
    // No page for the address and no 404 page: say it in the user's language.
    if (e.message.startsWith("No page in src/pages renders")) throw Object.assign(new Error(t("visual.err.pageNotFound", { path: pathname })), { notFound: true });
    throw e;
  });
  // An image not committed yet (an AI proposal's attachment) is a data URL in `overrides`, shown in place of its file.
  let html = out.html;
  for (const [path, content] of Object.entries(overrides)) if (content.startsWith("data:image/")) html = html.replaceAll(raw + encodeURIComponent(path), content);
  // Fonts load in CORS mode, and the sandboxed frame's null origin gets neither the CMS cookie nor a CORS header: inline them.
  const fontUrls = new Set<string>(html.match(new RegExp(`${raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^"')\\s]*?\\.(?:woff2?|ttf|otf)\\b`, "g")) ?? []);
  for (const url of fontUrls) html = html.replaceAll(url, await fontData(url).catch(() => url));
  return { ...out, html };
};
