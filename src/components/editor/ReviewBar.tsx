import { useState } from "react";
import { CircleCheck, ExternalLink, Eye, GitPullRequest, Loader2 } from "lucide-react";
import { button } from "@/components/ui/island";
import { t } from "@/lib/i18n-react";

export type Review = {
  branch: string;
  title: string;
  number: number;
  preview: string | null;
  url: string;
  approvals: { name: string; at: string }[];
  requireApproval: boolean;
  canApprove: boolean;
  canPublish: boolean;
};

/**
 * A change waiting for review: who approved it, its preview, and Approve / Publish / Discard.
 * `listUrl`: where to go after Discard; on the Reviews page (`showTitle`) it reloads instead.
 */
export default function ReviewBar({ api, listUrl, review: initial, showTitle = false }: { api: string; listUrl: string; review: Review; showTitle?: boolean }) {
  const [review, setReview] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const act = async (action: "approve" | "publish" | "discard") => {
    if (action === "discard" && !confirm(t("review.confirmDiscard"))) return;
    setBusy(action);
    setError("");
    const j = await fetch(`${api}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, branch: review.branch }) })
      .then((r) => r.json())
      .catch((e) => ({ error: e.message }));
    setBusy(null);
    if (j.error) return setError(j.error);
    if (action === "approve") return setReview(j.data);
    if (showTitle) return location.reload();
    location.href = action === "publish" ? `${location.pathname}?published=1` : listUrl;
  };

  const approved = review.approvals.length > 0;
  return (
    <div id={showTitle ? undefined : "review-bar"} className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
      <GitPullRequest className="size-4 text-amber-500" />
      <span>
        <span className="font-medium">{showTitle ? `${review.title}.` : t("review.inReview")}</span>{" "}
        {approved ? (
          <span className="text-emerald-600 dark:text-emerald-400">
            <CircleCheck className="inline size-3.5" /> {t("review.approvedBy", { names: review.approvals.map((a) => a.name).join(", ") })}
          </span>
        ) : (
          <span className="text-muted-foreground">{t(review.requireApproval ? "review.needsApproval" : "review.notApproved")}</span>
        )}
      </span>
      <a href={review.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
        #{review.number} <ExternalLink className="size-3.5" />
      </a>
      {review.preview && (
        <a href={review.preview} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
          <Eye className="size-3.5" /> {t("pages.preview")}
        </a>
      )}
      <div className="ml-auto flex gap-2">
        <button type="button" className={button("ghost", "sm")} disabled={!!busy} onClick={() => act("discard")}>{t("review.discard")}</button>
        {review.canApprove && (
          <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => act("approve")}>
            {busy === "approve" && <Loader2 className="animate-spin" />} {t("seo.approve")}
          </button>
        )}
        <button type="button" className={button("primary", "sm")} disabled={!!busy || !review.canPublish} onClick={() => act("publish")} title={review.canPublish ? undefined : t("review.needsApprovalFirst")}>
          {busy === "publish" && <Loader2 className="animate-spin" />} {t("collection.publish")}
        </button>
      </div>
      {error && <p role="alert" className="text-destructive w-full text-xs">{error}</p>}
    </div>
  );
}
