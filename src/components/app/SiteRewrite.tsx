import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Eye, Loader2 } from "lucide-react";
import { button } from "@/components/ui/island";
import ClarifyingQuestions from "@/components/app/ClarifyingQuestions";
import { adminRegion, isOwn, OWN, useOwnBusiness, type OwnStage } from "@/components/app/useOwnBusiness";
import { limitQuestion, splitList, type ClarifyingQuestion } from "@/lib/questionnaire";
import { t, type Key } from "@/lib/i18n-react";

type Stage = OwnStage | "services" | "confirm" | "run" | "done";
const FLOW: Stage[] = ["ownField", "ownName", "services", "ownAbout", "ownPhone", "ownEmail", "ownAddress", "confirm"];
const CARDS = FLOW.slice(0, -1);
type Result = { pull: string; number: number; branch: string; notes: string[] };

/**
 * "Adapt the site to another business": the chat's own-business cards (field → name → services → description →
 * phone → email → address), then the rewrite on a new branch with a pull request. `base`: /owner/repo/branch.
 */
export default function SiteRewrite({ base }: { base: string }) {
  const [stage, setStage] = useState<Stage>("ownField");
  // The services picked or typed in; null until the card is answered.
  const [servicesText, setServicesText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [job, setJob] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const lang = document.documentElement.lang || navigator.language.split("-")[0];
  // The first card opens empty: the suggestions come from what the owner types there (asked while typing, so the next cards are ready), not from the site's current business.
  const [typing, setTyping] = useState("");
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTyped(typing.trim().length >= 3 ? typing.trim() : ""), 700);
    return () => clearTimeout(timer);
  }, [typing]);
  const { business, ownTip, servicesTip, ownQuestion, answerOwn } = useOwnBusiness({ first: typed, enabled: true, lang });
  const at = FLOW.indexOf(stage);
  const next = () => (setError(""), setStage(FLOW[at + 1]));
  const back = () => (setError(""), at > 0 && setStage(FLOW[at - 1]));
  const reset = () => window.location.assign(base);
  const ownServices = servicesText !== null ? splitList(servicesText) : [];

  const card: ClarifyingQuestion | null = isOwn(stage)
    ? ownQuestion(stage)
    : stage === "services"
      ? limitQuestion(
          {
            question: t("maps.servicesQ", { name: business.name ?? "" }),
            why: servicesTip.busy ? t("maps.ownServicesFinding") : t("maps.ownServicesSuggest"),
            // What was answered stays on Back, your own additions too.
            options: [...new Set([...servicesTip.list, ...ownServices])].map((s) => ({ label: s, selected: ownServices.includes(s) })),
            allow_multiple: true,
          },
          30,
        )
      : null;
  const submit = (a: Parameters<typeof answerOwn>[1]) => {
    if (isOwn(stage)) {
      const value = answerOwn(stage, a);
      if (value === null) return setError(t("maps.ownRequired"));
      // Another field: the services picked for the old one may not fit.
      if (stage === "ownField" && value !== (business.field ?? "")) setServicesText(null);
    } else {
      const list = [...a.selected, ...splitList(a.custom)];
      setServicesText(list.length ? list.join(", ") : null);
    }
    next();
  };

  const start = async () => {
    setError("");
    setStage("run");
    setProgress(0);
    try {
      const region = adminRegion();
      const res = await fetch(`/api${base}/rewrite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: { ...business, services: ownServices }, country: region === "OTHER" ? "" : region }),
      });
      const body = await res.json().catch(() => ({ error: t("members.unexpected") }));
      if (!res.ok) throw new Error(body.error);
      setJob(body.data.job);
    } catch (e: any) {
      setError(e.message);
      setStage("confirm");
    }
  };
  // The rewrite runs on the server for minutes: asked about every few seconds.
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api${base}/rewrite?job=${encodeURIComponent(job)}`);
        const body = await res.json().catch(() => ({ error: t("members.unexpected") }));
        if (!res.ok) throw new Error(body.error);
        if (body.data.state === "running") return setProgress(body.data.progress ?? 0), setTick((n) => n + 1);
        setJob(null);
        if (body.data.state === "failed") throw new Error(body.data.error);
        setResult(body.data);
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

  const user = (text: string) => (
    <div className="flex justify-end">
      <p className="bg-muted max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm break-words whitespace-pre-wrap">{text}</p>
    </div>
  );
  const answers: [string, string | null][] = CARDS.slice(0, stage === "run" || stage === "done" ? CARDS.length : at).map((s) =>
    s === "services" ? [t("maps.servicesShort"), servicesText] : [t(`maps.${s}Q` as Key), String(business[OWN[s as OwnStage].key] ?? "") || null],
  );
  const preview = result && `/${base.split("/").slice(1, 3).join("/")}/${encodeURIComponent(result.branch)}/editor`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      {answers.map(([q, a], i) => (
        <div key={i} className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">{q}</p>
          {a && user(a)}
        </div>
      ))}

      {card && (
        <ClarifyingQuestions
          key={stage}
          questions={[card]}
          position={{ index: CARDS.indexOf(stage), total: CARDS.length }}
          error={error}
          loading={stage === "services" ? servicesTip.busy : isOwn(stage) && ownTip(stage)?.busy}
          onSubmit={(a) => submit(a[0])}
          onCustomChange={stage === "ownField" ? (_, v) => setTyping(v) : undefined}
          onBack={at > 0 ? back : undefined}
          onDismiss={reset}
          title={t("rewrite.title")}
          subtitle={t("rewrite.subtitle")}
        />
      )}

      {stage === "confirm" && (
        <section className="bg-card flex flex-col gap-3 rounded-xl border p-3 text-sm" aria-label={t("rewrite.title")}>
          <p className="font-medium">{t("rewrite.ready", { name: business.name ?? "" })}</p>
          <p className="text-muted-foreground">{t("rewrite.confirm")}</p>
          {error && (
            <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className={button("ghost") + " text-muted-foreground"} onClick={back}>
              {t("common.back")}
            </button>
            <button type="button" className={button("outline")} onClick={reset}>
              {t("common.cancel")}
            </button>
            <button type="button" className={button("primary") + " ml-auto"} onClick={start}>
              {t("rewrite.start")}
            </button>
          </div>
        </section>
      )}

      {stage === "run" && (
        <div className="bg-card flex flex-col gap-2 rounded-xl border p-3 text-sm">
          <p className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" /> {t("rewrite.working")}
            <span className="text-muted-foreground ml-auto tabular-nums">{new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "percent" }).format(progress / 100)}</span>
          </p>
          <div role="progressbar" aria-label={t("rewrite.working")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="bg-muted h-2 overflow-hidden rounded-full">
            <div className="bg-primary h-full transition-[width] duration-700" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {stage === "done" && result && (
        <section className="bg-card flex flex-col gap-3 rounded-xl border p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Check className="size-4 text-emerald-600" /> {t("rewrite.done")}
          </p>
          {result.notes.length > 0 && (
            <div className="text-amber-700 dark:text-amber-300">
              <p>{t("rewrite.kept")}</p>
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
