import { useEffect, useState } from "react";
import { CloudUpload, ExternalLink, Loader2 } from "lucide-react";
import { button } from "@/components/ui/island";

type Deploy = { step: string; progress: number; running: boolean; url?: string; error?: string };

/** "Deploy": builds the branch and puts it on the user's Cloudflare Workers, connecting Cloudflare first if needed. */
export default function DeployButton({ api, onDone }: { api: string; onDone: (text: string, error: boolean) => void }) {
  const [deploy, setDeploy] = useState<Deploy | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${api}/deploy`, { method: "POST" });
      const { data, error } = await res.json().catch(() => ({ error: "Unexpected response." }));
      if (!res.ok) throw new Error(error);
      if (data.connect) {
        // Back here with ?deploy=1 after Cloudflare's consent page, which starts the deploy.
        const back = new URL(location.href);
        back.searchParams.set("deploy", "1");
        const link = await fetch("/api/auth/link-social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "cloudflare", callbackURL: back.href }) });
        const { url, message } = await link.json().catch(() => ({}));
        if (!url) throw new Error(message || "Could not open Cloudflare.");
        return void location.assign(url);
      }
      setDeploy(data);
    } catch (e: any) {
      onDone(`Deploy failed: ${e.message}`, true);
    }
    setBusy(false);
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has("deploy")) {
      params.delete("deploy");
      history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}`);
      void start();
    } else fetch(`${api}/deploy`).then((r) => r.json()).then(({ data }) => data?.running && setDeploy(data), () => {});
  }, []);

  // Polls while the build runs, then reports the result once.
  useEffect(() => {
    if (!deploy?.running) return;
    const timer = setTimeout(async () => {
      const { data } = await fetch(`${api}/deploy`).then((r) => r.json()).catch(() => ({ data: deploy }));
      setDeploy(data);
      if (data && !data.running) onDone(data.error ? `Deploy failed: ${data.error}` : `Deployed to Cloudflare: ${data.url}`, Boolean(data.error));
    }, 1500);
    return () => clearTimeout(timer);
  }, [deploy]);

  const running = busy || deploy?.running;
  return (
    <>
      <button type="button" disabled={running} onClick={start} title={running ? deploy?.step : "Build this branch and put it live on your Cloudflare Workers"} className={button("outline", "sm")}>
        {running ? <Loader2 className="animate-spin" /> : <CloudUpload />} {running && deploy ? `${deploy.step} ${deploy.progress}%` : "Deploy"}
      </button>
      {deploy?.url && !running && (
        <a href={deploy.url} target="_blank" rel="noreferrer" title={deploy.url} className={button("ghost", "sm")}>
          <ExternalLink /> Live
        </a>
      )}
    </>
  );
}
