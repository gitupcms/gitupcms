import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { t } from "@/lib/i18n-react";
import { button } from "@/components/ui/island";

/**
 * The real player over its still picture. Frames inside the preview can't run scripts, so this one is the editor's own,
 * kept on the picture's place while the page scrolls. It is another site's page: it can't reach the editor.
 */
export default function EmbedPlayer({ frame, el, src, onClose }: { frame: HTMLIFrameElement; el: HTMLIFrameElement; src: string; onClose: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0;
    const follow = () => {
      const view = el.ownerDocument?.defaultView;
      if (!el.isConnected || !view || frame.contentDocument !== el.ownerDocument) return onClose();
      const r = el.getBoundingClientRect();
      // Cut off where the page cuts it off: a carousel's edge, a rounded card.
      let [top, right, bottom, left, radius] = [0, 0, 0, 0, view.getComputedStyle(el).borderRadius];
      for (let a = el.parentElement; a && a !== el.ownerDocument.body; a = a.parentElement) {
        const style = view.getComputedStyle(a);
        if (style.overflowX === "visible") continue;
        const p = a.getBoundingClientRect();
        if (radius === "0px" && Math.abs(p.width - r.width) < 4 && Math.abs(p.height - r.height) < 4) radius = style.borderRadius;
        [top, right, bottom, left] = [Math.max(top, p.top - r.top), Math.max(right, r.right - p.right), Math.max(bottom, r.bottom - p.bottom), Math.max(left, p.left - r.left)];
      }
      Object.assign(area.current!.style, { left: `${frame.offsetLeft + frame.clientLeft}px`, top: `${frame.offsetTop + frame.clientTop}px`, width: `${frame.clientWidth}px`, height: `${frame.clientHeight}px` });
      Object.assign(box.current!.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: radius, clipPath: top || right || bottom || left ? `inset(${top}px ${right}px ${bottom}px ${left}px)` : "" });
      id = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(id);
  }, [el, frame]);
  return (
    <div ref={area} className="pointer-events-none absolute z-[5] overflow-hidden rounded-lg">
      <div ref={box} className="pointer-events-auto absolute overflow-hidden bg-black">
        <iframe
          title={el.title || t("visual.preview")}
          src={src}
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox allow-forms"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full border-0"
        />
        <button type="button" aria-label={t("common.close")} title={t("common.close")} onClick={onClose} className={`${button("outline", "icon")} absolute top-2 right-2`}>
          <X />
        </button>
      </div>
    </div>
  );
}
