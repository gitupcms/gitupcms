import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Eye, Loader2 } from "lucide-react";
import { button } from "@/components/ui/island";
import ClarifyingQuestions from "@/components/app/ClarifyingQuestions";
import { useGeoPages } from "@/components/app/GeoPagesCard";
import { t } from "@/lib/i18n-react";

type Info = { supported: boolean; pages: number; country: string; address: string };
type Result = { pull: string; number: number; branch: string; notes: string[]; added: number };

const api = async (url: string, init?: RequestInit) => {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({ error: t("members.unexpected") }));
  if (!res.ok) throw new Error(body.error);
  return body.data;
};

/**
 * "Add location pages" to a built site: the chat's location card, then the pages on a new branch with a pull
 * request (api/[owner]/[repo]/[branch]/locations.ts). `base`: /owner/repo/branch.
 */
export default function SiteLocations({ base }: { base: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  useEffect(() => void api(`/api${base}/locations`).then(setInfo, (e) => setError(e.message)), [base]);
  if (!info)
    return error ? (
      <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3 text-sm">
        {error}
      </p>
    ) : (
      <Loader2 className="text-muted-foreground size-4 animate-spin" />
    );
  if (!info.supported) return <p className="bg-muted/40 rounded-lg border p-3 text-sm">{t("locations.unsupported")}</p>;
  return <Flow base={base} info={info} />;
}

function Flow({ base, info }: { base: string; info: Info }) {
  const [stage, setStage] = useState<"geo" | "confirm" | "run" | "done">("geo");
  const [error, setError] = useState("");
  const [job, setJob] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const geo = useGeoPages({ found: info.country, near: info.address, optional: false });
  const reset = () => window.location.assign(base);

  const start = async () => {
    setError("");
    setStage("run");
    setProgress(0);
    try {
      const data = await api(`/api${base}/locations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ geoPages: geo.body }) });
      setJob(data.job);
    } catch (e: any) {
      setError(e.message);
      setStage("confirm");
    }
  };
  // The job runs on the server for minutes: asked about every few seconds.
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(async () => {
      try {
        const data = await api(`/api${base}/locations?job=${encodeURIComponent(job)}`);
        if (data.state === "running") return setProgress(data.progress ?? 0), setTick((n) => n + 1);
        setJob(null);
        if (data.state === "failed") throw new Error(data.error);
        setResult(data);
        setStage("done");
      } catch (e: any) {
        setJob(null);
        setError(e.message);
        setStage("confirm");
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [job, tick]);
  useEffect(() => void end.current?.scrollIntoView({ block: "end", behavior: "smooth" }), [stage, error]);

  const preview = result && `/${base.split("/").slice(1, 3).join("/")}/${encodeURIComponent(result.branch)}/editor`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      {info.pages > 0 && <p className="text-muted-foreground text-sm">{t("locations.introMore", { n: info.pages })}</p>}

      {stage === "geo" ? (
        <ClarifyingQuestions
          questions={[{ question: t("locations.question"), allow_custom: false, required: true }]}
          error={error}
          onSubmit={() => (setError(""), setStage("confirm"))}
          onDismiss={reset}
          title={t("locations.title")}
          subtitle={t("locations.subtitle")}
          ready={geo.ready}
        >
          {geo.fields}
        </ClarifyingQuestions>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">{t("locations.question")}</p>
          <div className="flex justify-end">
            <p className="bg-muted max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm break-words whitespace-pre-wrap">{geo.summary}</p>
          </div>
        </div>
      )}

      {stage === "confirm" && (
        <section className="bg-card flex flex-col gap-3 rounded-xl border p-3 text-sm" aria-label={t("locations.title")}>
          <p className="font-medium">{t("locations.ready", { n: geo.body.places.length })}</p>
          <p className="text-muted-foreground">{t("locations.confirm")}</p>
          {error && (
            <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className={button("ghost") + " text-muted-foreground"} onClick={() => (setError(""), setStage("geo"))}>
              {t("common.back")}
            </button>
            <button type="button" className={button("outline")} onClick={reset}>
              {t("common.cancel")}
            </button>
            <button type="button" className={button("primary") + " ml-auto"} onClick={start}>
              {t("locations.start")}
            </button>
          </div>
        </section>
      )}

      {stage === "run" && (
        <div className="bg-card flex flex-col gap-2 rounded-xl border p-3 text-sm">
          <p className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" /> {t("locations.working")}
            <span className="text-muted-foreground ml-auto tabular-nums">{new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "percent" }).format(progress / 100)}</span>
          </p>
          <div role="progressbar" aria-label={t("locations.working")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="bg-muted h-2 overflow-hidden rounded-full">
            <div className="bg-primary h-full transition-[width] duration-700" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {stage === "done" && result && (
        <section className="bg-card flex flex-col gap-3 rounded-xl border p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Check className="size-4 text-emerald-600" /> {t("locations.done", { n: result.added })}
          </p>
          {result.notes.length > 0 && (
            <div className="text-amber-700 dark:text-amber-300">
              <p>{t("locations.notes")}</p>
              <ul className="list-inside list-disc text-xs">
                {result.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <a href={preview!} className={button("primary")}>
              <Eye /> {t("rewrite.preview")}
            </a>
            <a href={result.pull} target="_blank" rel="noreferrer" className={button("outline")}>
              <ExternalLink /> {t("rewrite.pull", { n: result.number })}
            </a>
            <a href={`${base}/reviews`} className={button("ghost")}>
              {t("rewrite.reviews")}
            </a>
          </div>
        </section>
      )}
      <div ref={end} />
    </div>
  );
}
