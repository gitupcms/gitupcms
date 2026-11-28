import { useEffect, useRef, useState } from "react";
import { Copy, File, Loader2, Upload } from "lucide-react";
import { button } from "@/components/ui/island";
import { t } from "@/lib/i18n-react";

type Item = { key: string; size: number; modified: string | null; url: string };

/** Files in an R2/S3 media library: browse, upload, copy the link entries use. */
export default function BucketLibrary({ api, library, canEdit }: { api: string; library: string; canEdit: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = () =>
    fetch(`${api}/bucket?library=${encodeURIComponent(library)}`)
      .then((r) => r.json())
      .then((j) => (j.error ? setError(j.error) : setItems(j.data)))
      .catch((e) => setError(e.message));
  useEffect(() => void load(), []);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    for (const file of files) {
      const form = new FormData();
      form.set("library", library);
      form.set("file", file);
      const j = await fetch(`${api}/bucket`, { method: "POST", body: form }).then((r) => r.json()).catch((e) => ({ error: e.message }));
      if (j.error) setError(j.error);
    }
    setBusy(false);
    load();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <p className="text-muted-foreground text-sm">{items ? t(items.length === 1 ? "media.file" : "media.files", { n: items.length }) : t("media.loading")}</p>
        {canEdit && (
          <>
            <input ref={input} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
            <button type="button" className={`${button("primary")} ml-auto`} disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Loader2 className="animate-spin" /> : <Upload />} {t("media.uploadButton")}
            </button>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
      {!items && !error && <Loader2 className="text-muted-foreground size-5 animate-spin" />}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {items?.map((item) => (
          <li key={item.key} className="flex min-w-0 flex-col gap-1.5 rounded-lg border p-2">
            {/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(item.key) ? (
              <img src={item.url} alt="" loading="lazy" className="bg-muted aspect-square w-full rounded object-cover" />
            ) : (
              <File className="text-muted-foreground aspect-square size-full p-6" />
            )}
            <span className="truncate text-xs" title={item.key}>{item.key.split("/").pop()}</span>
            <button type="button" className={button("outline", "sm")} onClick={() => navigator.clipboard.writeText(item.url)}>
              <Copy /> {t("invite.copyLabel")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
