import { useEffect, useRef, useState } from "react";
import ReactCrop, { centerCrop, makeAspectCrop, type PercentCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { encodeImage } from "./encode";
import { t } from "@/lib/i18n-react";

const ASPECTS = [
  { label: "media.aspectFree", value: undefined },
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "16:9", value: 16 / 9 },
];
// Canvas cannot write GIF or AVIF, so those are saved as PNG.
const OUTPUT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

const fullCrop = (): PercentCrop => ({ unit: "%", x: 0, y: 0, width: 100, height: 100 });

/** Crop dialog. Saves a new file in the same format, which then replaces the original. */
export function ImageEditor({ src, name, onClose, onSave }: { src: string; name: string; onClose: () => void; onSave: (file: File) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [crop, setCrop] = useState<PercentCrop>(fullCrop);
  const [aspect, setAspect] = useState<number | undefined>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => dialog.current?.showModal(), []);

  const pickAspect = (value: number | undefined) => {
    setAspect(value);
    const img = image.current;
    if (!value || !img) return setCrop(fullCrop());
    setCrop(centerCrop(makeAspectCrop({ unit: "%", width: 100 }, value, img.naturalWidth, img.naturalHeight), img.naturalWidth, img.naturalHeight));
  };

  const save = async () => {
    const img = image.current!;
    const ext = name.split(".").pop()!.toLowerCase();
    const type = OUTPUT[ext] ?? "image/png";
    // Percent crop -> pixels of the original image, whatever size it is shown at.
    const area = {
      x: Math.round((crop.x / 100) * img.naturalWidth),
      y: Math.round((crop.y / 100) * img.naturalHeight),
      width: Math.max(1, Math.round((crop.width / 100) * img.naturalWidth)),
      height: Math.max(1, Math.round((crop.height / 100) * img.naturalHeight)),
    };
    setSaving(true);
    try {
      const blob = await encodeImage(src, type, area);
      onSave(new File([blob], OUTPUT[ext] ? name : name.replace(/\.[^.]+$/, ".png"), { type }));
    } catch (e: any) {
      setError(e.message);
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="image-editor-title"
      className="bg-background text-foreground m-auto w-[min(56rem,calc(100vw-2rem))] rounded-xl border p-0 shadow-lg backdrop:bg-black/50"
    >
      <div className="grid gap-4 p-5">
        <div className="grid gap-1">
          <h2 id="image-editor-title" className="text-lg font-semibold">{t("media.editImage")}</h2>
          <p className="text-muted-foreground text-sm">{t("media.cropHelp", { name })}</p>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("media.aspectRatio")}>
          {ASPECTS.map((a) => (
            <button
              key={a.label}
              type="button"
              aria-pressed={aspect === a.value}
              onClick={() => pickAspect(a.value)}
              className={`h-7 rounded-md border px-2.5 text-xs ${aspect === a.value ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/60"}`}
            >
              {a.value ? a.label : t("media.aspectFree")}
            </button>
          ))}
        </div>
        <div className="bg-muted/30 grid max-h-[60vh] place-items-center overflow-auto rounded-lg border p-2">
          <ReactCrop crop={crop} aspect={aspect} onChange={(_, percent) => setCrop(percent)} keepSelection>
            <img ref={image} src={src} alt="" className="max-h-[56vh]" />
          </ReactCrop>
        </div>
        {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="hover:bg-muted h-9 rounded-lg border px-4 text-sm font-medium" onClick={() => dialog.current?.close()}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn-emphasis h-9 rounded-lg px-4 text-sm font-medium disabled:opacity-50"
            disabled={saving || !crop.width || !crop.height}
            onClick={() => void save()}
          >
            {saving ? t("media.saving") : t("seo.save")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
