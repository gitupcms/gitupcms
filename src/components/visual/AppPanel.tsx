import { useEffect, useRef, useState } from "react";
import { CircleCheck, CircleX, ExternalLink, FlaskConical, KeyRound, Loader2, Sparkles } from "lucide-react";
import { button, sectionLabel } from "@/components/ui/island";
import { t, type Key } from "@/lib/i18n-react";

type Line = { id: string; ok: boolean; detail?: string };
export type AppStatus = {
  id: string; running: boolean; step: string; progress: number; lines: Line[]; passed: boolean; error: string | null; canTry: boolean;
  changes: { pages: { path: string; access: string; isNew: boolean }[]; tables: string[]; files: string[]; panel: { path: string; label: string }[] };
};
const MAX_FIXES = 2;

/** Starts the Cloudflare consent page with what an app needs, and comes back here. */
export const connectCloudflare = async (scopes: string[], back = location.href) => {
  const res = await fetch("/api/auth/link-social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "cloudflare", callbackURL: back, scopes }) });
  const { url, message } = await res.json().catch(() => ({}));
  if (!url) throw new Error(message || t("visual.cloudflareFailed"));
  location.assign(url);
};

/**
 * The checks an app has to pass before Publish: started for every new version, shown in plain words, and given back to the
 * AI when they fail (twice at most). `version` names the unpublished changes; a pass only counts for that version.
 */
export default function AppPanel({ api, version, busy, start, onFix, onPassed, connect, onKeys }: {
  api: string;
  version: string;
  /** The AI is writing. */
  busy: boolean;
  start: () => Promise<AppStatus>;
  onFix: (problems: string, attempt: number) => void;
  onPassed: (version: string | null) => void;
  /** Scopes to connect Cloudflare with, after Publish said they are missing. */
  connect: string[] | null;
  /** Opens the page for the payment and e-mail keys (site admins). */
  onKeys?: () => void;
}) {
  const key = `gitupcms-app-check:${api}`;
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [checked, setChecked] = useState<{ id: string; version: string } | null>(() => JSON.parse(sessionStorage.getItem(key) ?? "null"));
  const fixes = useRef(0);
  const handled = useRef("");
  const current = checked?.version === version && status?.id === checked.id ? status : null;

  const run = async () => {
    setStarting(true);
    setError("");
    try {
      const next = await start();
      const mark = { id: next.id, version };
      sessionStorage.setItem(key, JSON.stringify(mark));
      setChecked(mark);
      setStatus(next);
    } catch (e: any) {
      setError(e.message);
    }
    setStarting(false);
  };

  // A new version is checked by itself; after a reload the last result is picked up again.
  useEffect(() => {
    if (busy) return;
    if (checked?.version === version) {
      if (!status) fetch(`${api}/visual/app`).then((r) => r.json()).then(({ data }) => (data?.id === checked.id ? setStatus(data) : setChecked(null)), () => {});
      return;
    }
    const timer = setTimeout(() => void run(), 600);
    return () => clearTimeout(timer);
  }, [version, busy, checked?.version]);

  useEffect(() => {
    if (!status?.running) return;
    const timer = setTimeout(async () => {
      const res = await fetch(`${api}/visual/app`).then((r) => r.json(), () => null);
      if (res?.data) setStatus(res.data);
      else if (res) setStatus(null), setChecked(null);
      else setStatus({ ...status });
    }, 1500);
    return () => clearTimeout(timer);
  }, [status]);

  const failed = current?.lines.filter((l) => !l.ok) ?? [];
  const fix = () => {
    fixes.current++;
    onFix(failed.map((l) => `[${l.id}] ${t(`app.checkBad.${l.id}` as Key)}\n${l.detail ?? ""}`).join("\n\n"), fixes.current);
  };
  useEffect(() => {
    onPassed(current?.passed ? version : null);
    if (!current || current.running || handled.current === current.id) return;
    handled.current = current.id;
    if (current.passed) fixes.current = 0;
    else if (failed.length && fixes.current < MAX_FIXES) fix();
  }, [current]);

  const running = starting || Boolean(current?.running);
  const link = (path: string, label: string) => (
    <a key={path} href={`${api}/visual/app?open=${encodeURIComponent(path)}`} target="_blank" rel="noreferrer" className={button("outline", "sm")}>
      <ExternalLink /> {label}
    </a>
  );
  return (
    <section aria-label={t("app.checks")} className="grid min-w-0 grid-cols-1 gap-2 border-t px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className={sectionLabel}>{t("app.checks")}</span>
        <button type="button" className={button("outline", "sm")} disabled={running || busy} onClick={() => ((fixes.current = 0), void run())}>
          {running ? <Loader2 className="animate-spin" /> : <FlaskConical />} {running && current ? `${current.progress}%` : t(current ? "app.runAgain" : "app.run")}
        </button>
      </div>
      <div role="status" className="grid min-w-0 grid-cols-1 gap-2 text-xs">
        {!current && !error && <p className="text-muted-foreground">{t("app.checksHint")}</p>}
        {current?.running && <p className="text-muted-foreground">{current.step}…</p>}
        {current && current.lines.length > 0 && (
          <ul className="grid max-h-56 min-w-0 grid-cols-1 gap-1 overflow-y-auto">
            {current.lines.map((l) => (
              <li key={l.id} className="grid min-w-0 grid-cols-1 gap-1">
                <span className="flex items-start gap-1.5">
                  {l.ok ? <CircleCheck className="mt-px size-3.5 shrink-0 text-green-600 dark:text-green-400" /> : <CircleX className="text-destructive mt-px size-3.5 shrink-0" />}
                  {t(`app.${l.ok ? "check" : "checkBad"}.${l.id}` as Key)}
                </span>
                {!l.ok && l.detail && (
                  <details className="ml-5">
                    <summary className="text-muted-foreground cursor-pointer">{t("app.details")}</summary>
                    <pre className="bg-muted mt-1 max-h-40 overflow-auto rounded p-2 text-[11px] whitespace-pre-wrap">{l.detail}</pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        {(error || current?.error) && <p className="text-destructive wrap-anywhere">{error || current?.error}</p>}
        {failed.length > 0 && !running && !busy && (
          <div className="grid gap-2">
            {fixes.current >= MAX_FIXES && <p>{t("app.gaveUp")}</p>}
            <button type="button" className={`${button("outline", "sm")} justify-self-start`} onClick={fix}><Sparkles /> {t("app.fix")}</button>
          </div>
        )}
        {current?.passed && <p className="font-medium">{t("app.passed")}</p>}
        {onKeys && (
          <button type="button" className={`${button("outline", "sm")} justify-self-start`} onClick={onKeys}><KeyRound /> {t("app.keys")}</button>
        )}
        {current?.canTry && (
          <div className="grid gap-1.5">
            <p className="text-muted-foreground">{t("app.try")}</p>
            <div className="flex flex-wrap gap-1.5">
              {link(current.changes.pages.find((p) => p.access === "public" && p.isNew && !p.path.includes("[") && p.path !== "/giris")?.path.replace(/$/, "/") ?? "/", t("app.trySite"))}
              {link("/__test/mails", t("app.tryMails"))}
              {current.changes.panel.map((p) => link(`/__test/owner?to=${encodeURIComponent(p.path)}`, p.label))}
            </div>
          </div>
        )}
        {current && !current.running && (
          <details>
            <summary className="cursor-pointer font-medium">{t("app.changes")}</summary>
            <div className="mt-1.5 grid min-w-0 grid-cols-1 gap-2">
              {current.changes.pages.some((p) => p.isNew) && (
                <div>
                  <p className="text-muted-foreground">{t("app.pages")}</p>
                  <ul>{current.changes.pages.filter((p) => p.isNew).map((p) => <li key={p.path} className="wrap-anywhere"><code>{p.path}</code> · {p.access === "?" ? "?" : t(`app.access.${p.access}` as Key)}</li>)}</ul>
                </div>
              )}
              {current.changes.tables.length > 0 && <p><span className="text-muted-foreground">{t("app.tables")}:</span> {current.changes.tables.join(", ")}</p>}
              <p className="wrap-anywhere"><span className="text-muted-foreground">{t("app.files")} ({current.changes.files.length}):</span> {current.changes.files.join(", ")}</p>
            </div>
          </details>
        )}
        {connect && (
          <div className="grid gap-2 rounded-lg border p-2">
            <p>{t("app.connect")}</p>
            <button type="button" className={`${button("primary", "sm")} justify-self-start`} onClick={() => connectCloudflare(connect).catch((e) => setError(e.message))}>{t("app.connectButton")}</button>
          </div>
        )}
      </div>
    </section>
  );
}
