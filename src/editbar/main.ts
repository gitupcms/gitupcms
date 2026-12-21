import { addPendingImage, decodePayload, emptyPending, normalizePending, pendingCount, pendingKey, remainingMinutes, setPendingFile, syncPendingBody, upsertPendingEdit, usedImages, type Pending, type PendingEdit, type PendingFile, type PendingImage } from "./state.ts";
import { initBody } from "./body.ts";
import { initInline } from "./inline.ts";

type Texts = Record<string, string>;
const TEXTS: Texts = ((window as any).__gitupcmsEditText ?? {}) as Texts;
const t = (key: string, vars: Record<string, string | number> = {}) =>
  (TEXTS[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));

const TOKEN_KEY = "gitupcms-edit";
const MODE_KEY = "gitupcms-edit-mode";
const script = document.currentScript as HTMLScriptElement | null;
const APP = script?.src ? new URL(script.src).origin : location.origin;

const readToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
const dropToken = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
};

let token = readToken();
const payload = decodePayload(token);

/** The CMS page that signs a new edit token and sends the browser back to this page. */
const viewUrl = (renew?: string) =>
  `${APP}/${[payload!.o, payload!.r, payload!.b].map(encodeURIComponent).join("/")}/view?${new URLSearchParams({ path: location.pathname + location.search, ...(renew ? { renew } : {}) })}`;

const RENEW_KEY = "gitupcms-edit-renewed";
/**
 * The token lasts an hour; an editor still signed in to the CMS gets a new one without noticing. Once per tab (or on a
 * reload), so a browser that is signed out isn't sent back and forth on every page.
 */
const renew = () => {
  if (window.top !== window) return;
  try {
    const reload = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
    if (sessionStorage.getItem(RENEW_KEY) && !reload) return;
    sessionStorage.setItem(RENEW_KEY, "1");
  } catch {
    return;
  }
  location.replace(viewUrl(token!));
};

// In a frame the bar could be clicked for the editor without them seeing it.
if (window.top !== window || (payload && payload.origin !== location.origin)) token = null;
else if (token && !payload) dropToken();
else if (token && payload && payload.exp * 1000 <= Date.now()) renew();
else if (token) mount();

function mount() {
  const site = `${payload!.o}/${payload!.r}/${payload!.b}`;
  const API = `${APP}/api/${site}/visual/edit`;
  const PENDING_KEY = pendingKey(payload!.o, payload!.r, payload!.b);
  const STYLE = `
    :host { position: fixed; width: max-content; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 2147483001; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    .bar { display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 24px); flex-wrap: wrap; justify-content: center; background: #18181b; color: #fafafa; border: 1px solid #3f3f46; border-radius: 999px; padding: 6px 10px; box-shadow: 0 8px 24px rgba(0, 0, 0, .35); font-size: 13px; line-height: 1.2; }
    button { font: inherit; color: inherit; background: #27272a; border: 1px solid #3f3f46; border-radius: 999px; padding: 7px 12px; cursor: pointer; }
    button:hover { background: #3f3f46; }
    button:focus-visible { outline: 2px solid #a1a1aa; outline-offset: 2px; }
    button:disabled { opacity: .45; cursor: default; }
    button[aria-pressed="true"] { background: #dd641e; border-color: #dd641e; color: #fff; }
    .remaining { color: #d4d4d8; font-variant-numeric: tabular-nums; padding: 0 2px; }
    .msg { color: #a1a1aa; font-size: 12px; max-width: 240px; }
  `;

  const host = document.createElement("div");
  host.id = "gitupcms-edit-bar";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = STYLE;
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", t("editbar.edit"));

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.textContent = t("editbar.edit");
  editBtn.setAttribute("aria-label", t("editbar.edit"));

  const remaining = document.createElement("span");
  remaining.className = "remaining";

  const refreshBtn = document.createElement("button");
  refreshBtn.type = "button";
  refreshBtn.textContent = t("editbar.refresh");
  refreshBtn.setAttribute("aria-label", t("editbar.refresh"));

  const publishBtn = document.createElement("button");
  publishBtn.type = "button";

  const discardBtn = document.createElement("button");
  discardBtn.type = "button";
  discardBtn.textContent = t("editbar.discard");
  discardBtn.setAttribute("aria-label", t("editbar.discard"));

  const msg = document.createElement("span");
  msg.className = "msg";
  msg.setAttribute("role", "status");
  msg.setAttribute("aria-live", "polite");

  bar.append(editBtn, remaining, refreshBtn, discardBtn, publishBtn, msg);
  shadow.append(style, bar);
  document.documentElement.appendChild(host);

  let editing = false;
  try {
    editing = localStorage.getItem(MODE_KEY) === "1";
  } catch {}
  let pending: Pending = emptyPending();
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (raw) pending = normalizePending(JSON.parse(raw));
  } catch {}
  let busy = false;
  let message = "";
  try {
    sessionStorage.removeItem(RENEW_KEY);
  } catch {}

  const savePending = () => {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    } catch {}
  };

  const setEditing = (on: boolean) => {
    editing = on;
    try {
      localStorage.setItem(MODE_KEY, on ? "1" : "0");
    } catch {}
    document.documentElement.classList.toggle("gitupcms-editing", on);
    window.dispatchEvent(new CustomEvent("gitupcms:edit-mode", { detail: { on } }));
  };

  const render = () => {
    const count = pendingCount(pending);
    editBtn.setAttribute("aria-pressed", editing ? "true" : "false");
    const minutes = remainingMinutes(payload!.exp);
    remaining.textContent = minutes ? t("editbar.remaining", { minutes }) : t("editbar.expired");
    publishBtn.textContent = t("editbar.publish", { count });
    publishBtn.disabled = busy || count === 0 || !minutes;
    discardBtn.hidden = count === 0;
    discardBtn.disabled = busy;
    publishBtn.setAttribute("aria-label", t("editbar.publish", { count }));
    msg.textContent = message;
  };

  const teardown = () => {
    dropToken();
    document.documentElement.classList.remove("gitupcms-editing");
    host.remove();
    window.dispatchEvent(new CustomEvent("gitupcms:edit-mode", { detail: { on: false } }));
  };

  editBtn.addEventListener("click", () => {
    setEditing(!editing);
    render();
  });
  // Refresh also starts a new hour; signed out of the CMS, it goes through its sign-in page and comes back.
  refreshBtn.addEventListener("click", () => location.assign(viewUrl()));
  // Unpublished edits live in localStorage; dropping them and reloading restores the published page.
  discardBtn.addEventListener("click", () => {
    if (busy) return;
    pending = emptyPending();
    savePending();
    location.reload();
  });

  publishBtn.addEventListener("click", async () => {
    if (busy || pendingCount(pending) === 0) return;
    busy = true;
    message = "";
    render();
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish", files: [...pending.files, ...usedImages(pending).map(({ path, blob }) => ({ path, blob }))], edits: pending.edits, count: pendingCount(pending) }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        busy = false;
        teardown();
        return;
      }
      if (res.ok) {
        pending = emptyPending();
        savePending();
        const failed = data?.data?.failed?.[0]?.reason;
        message = typeof failed === "string" ? failed : t("editbar.published");
        if (editing) {
          setEditing(false);
          setEditing(true);
        }
      } else if (res.status === 400 || res.status === 409) {
        message = (data && typeof data.error === "string" && data.error) || t("editbar.error");
      } else {
        message = (data && typeof data.error === "string" && data.error) || t("editbar.error");
      }
    } catch {
      message = t("editbar.error");
    }
    busy = false;
    render();
  });

  const pendingApi = {
    addEdit(edit: PendingEdit) {
      pending = upsertPendingEdit(pending, edit);
      savePending();
      render();
      return pendingCount(pending);
    },
    setFile(file: PendingFile) {
      pending = setPendingFile(pending, file);
      savePending();
      render();
      return pendingCount(pending);
    },
    file(path: string) {
      return pending.files.find((f) => f.path === path) ?? null;
    },
    syncBody(file: { path: string; sha: string | null; head: string | null; body: string; originalBody: string | null }) {
      pending = syncPendingBody(pending, file);
      savePending();
      render();
      return pendingCount(pending);
    },
    addImage(image: PendingImage) {
      pending = addPendingImage(pending, image);
      savePending();
    },
    images() {
      return pending.images;
    },
    count() {
      return pendingCount(pending);
    },
  };
  const setMessage = (text: string) => {
    message = text;
    render();
  };

  initInline({ pending: pendingApi });
  initBody({ api: API, token: token!, t, pending: pendingApi, setMessage });

  setEditing(editing);
  render();

  // Once expired the bar stays with "Refresh": closing it would take unpublished edits out of sight.
  setInterval(render, 30_000);
}
