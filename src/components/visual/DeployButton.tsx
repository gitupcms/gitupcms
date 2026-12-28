import { useEffect, useState, type RefObject } from "react";
import { CloudUpload, ExternalLink, Loader2, Sparkles } from "lucide-react";
import { button } from "@/components/ui/island";
import { t } from "@/lib/i18n-react";
import { openInEditor, viewSiteUrl } from "./viewStore";

const STARTED = "gitupcms-deploy-started";

type Deploy = { step: string; progress: number; running: boolean; url?: string; error?: string; git?: { connected: boolean; reason?: string; detail?: string } };
type Build = { state: "running" | "success" | "failed" | "none"; log?: string; at?: string };

/** "Deploy": builds the branch and puts it on the user's Cloudflare Workers, connecting Cloudflare first if needed. */
export default function DeployButton({ api, path, startRef, deployedUrl, onDone, onDeployed }: { api: string; /** The page open in the preview: the live site opens there. */ path: string; /** Lets the editor's /deploy press this button. */ startRef?: RefObject<(() => void) | null>; deployedUrl?: string | null; onDone: (text: string, error: boolean) => void; onDeployed?: (url: string) => void }) {
  const [deploy, setDeploy] = useState<Deploy | null>(null);
  const [deployed, setDeployed] = useState(deployedUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [build, setBuild] = useState<Build | null>(null);

  const start = async () => {
    setBusy(true);
    setBuild(null);
    try {
      const res = await fetch(`${api}/deploy`, { method: "POST" });
      const { data, error } = await res.json().catch(() => ({ error: t("visual.unexpected") }));
      if (!res.ok) throw new Error(error);
      if (data.connect) {
        // Back here with ?deploy=1 after Cloudflare's consent page, which starts the deploy.
        const back = new URL(location.href);
        back.searchParams.set("deploy", "1");
        const link = await fetch("/api/auth/link-social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "cloudflare", callbackURL: back.href }) });
        const { url, message } = await link.json().catch(() => ({}));
        if (!url) throw new Error(message || t("visual.cloudflareFailed"));
        // ?deploy=1 only deploys when this browser started the connection (not from a shared link).
        sessionStorage.setItem(STARTED, api);
        return void location.assign(url);
      }
      setDeploy(data);
    } catch (e: any) {
      onDone(t("visual.deployFailed", { error: e.message }), true);
    }
    setBusy(false);
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has("deploy")) {
      params.delete("deploy");
      history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}`);
      const mine = sessionStorage.getItem(STARTED) === api;
      sessionStorage.removeItem(STARTED);
      if (mine) void start();
    } else fetch(`${api}/deploy`).then((r) => r.json()).then(({ data }) => data?.running && setDeploy(data), () => {});
  }, []);

  useEffect(() => {
    if (!startRef) return;
    startRef.current = () => void start();
    return () => void (startRef.current = null);
  });

  // Polls while the build runs, then reports the result once.
  useEffect(() => {
    if (!deploy?.running) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${api}/deploy`);
        const { data, error } = await res.json().catch(() => ({ error: t("visual.unexpected") }));
        // An error answer, or no deploy any more (the server restarted): stop and say so.
        if (!res.ok || error || !data) throw new Error(error ?? t("visual.unexpected"));
        setDeploy(data);
        if (!data.running && data.url && !data.error) {
          setDeployed(data.url);
          onDeployed?.(data.url);
        }
        if (!data.running) onDone(data.error ? t("visual.deployFailed", { error: data.error }) : t("visual.deployed", { url: data.url }), Boolean(data.error));
      } catch (e: any) {
        setDeploy(null);
        onDone(t("visual.deployFailed", { error: e.message }), true);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [deploy]);

  const gitReady = Boolean(deploy && !deploy.running && deploy.git?.connected);

  // Polls the Cloudflare Workers Build while it runs (at most 15 minutes), then reports the outcome.
  useEffect(() => {
    if (!gitReady) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;
    const check = async () => {
      try {
        const res = await fetch(`${api}/deploy?builds=1`);
        const { data } = await res.json().catch(() => ({}));
        if (stopped) return;
        if (data?.state) setBuild(data);
        if (data?.state === "success" || data?.state === "failed") return;
      } catch {}
      if (stopped || ++polls >= 90) return;
      timer = setTimeout(check, 10_000);
    };
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [gitReady, api]);

  const fixWithAi = () => {
    const editorApi = api.replace(/\/seo$/, "");
    const prompt = `The Cloudflare Workers build of this site failed. Fix the cause in the repository files (package.json, pnpm-workspace.yaml, config), don't only describe it. Build log (tail):\n${build?.log ?? ""}`;
    openInEditor(editorApi, prompt);
  };

  const running = busy || deploy?.running;
  return (
    <>
      <button type="button" disabled={running} onClick={start} title={running ? deploy?.step : t("visual.deployHint")} className={button("outline", "sm")}>
        {running ? <Loader2 className="animate-spin" /> : <CloudUpload />} {running && deploy ? `${deploy.step} ${deploy.progress}%` : deployed ? t("visual.redeploy") : t("visual.deploy")}
      </button>
      {deployed && !running && (
        <a href={viewSiteUrl(api, path)} target="_blank" rel="noreferrer" title={t("visual.viewDeployed")} aria-label={t("visual.viewDeployed")} className={button("ghost", "sm")}>
          <ExternalLink />
        </a>
      )}
      {deploy?.git && !running && deploy.git.connected && <span className="text-xs text-muted-foreground">{t("visual.gitConnected")}</span>}
      {gitReady && build && build.state !== "none" && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {build.state === "running" && <Loader2 className="size-3 animate-spin" />}
          {t(build.state === "running" ? "visual.build.running" : build.state === "success" ? "visual.build.success" : "visual.build.failed")}
          {build.state === "failed" && (
            <button type="button" onClick={fixWithAi} className={button("outline", "sm")}>
              <Sparkles /> {t("visual.build.fixAi")}
            </button>
          )}
        </span>
      )}
      {deploy?.git && !running && !deploy.git.connected && deploy.git.reason === "githubApp" && (
        <a href="https://github.com/apps/cloudflare-workers-and-pages" target="_blank" rel="noreferrer" className="text-xs underline">
          {t("visual.gitInstallApp")}
        </a>
      )}
    </>
  );
}
