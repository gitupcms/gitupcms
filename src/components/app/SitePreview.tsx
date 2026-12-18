import { useState } from "react";

/**
 * A page of the site through the AI Editor's preview proxy (the preview URL, or `astro dev` run here when
 * there is none). The proxy answers "starting…" with a gitupcms-wait page meanwhile: reload until the site is up.
 */
export function SitePreview({ api, path, title, className }: { api: string; path: string; title: string; className?: string }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <iframe
      key={`${path}#${attempt}`}
      src={`${api}/visual/preview?path=${encodeURIComponent(path)}`}
      title={title}
      sandbox="allow-same-origin"
      className={className}
      onLoad={(e) => {
        if (e.currentTarget.contentDocument?.querySelector('meta[name="gitupcms-wait"]')) setTimeout(() => setAttempt((n) => n + 1), 2000);
      }}
    />
  );
}
