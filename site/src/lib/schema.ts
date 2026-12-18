/** Built asset URLs keyed by their path under src/assets/site-images; Vite fills this at build time. */
let assets: Record<string, { default: ImageMetadata }> = {};
try {
  assets = import.meta.glob("/src/assets/site-images/**/*.{webp,png,jpg,jpeg,svg}", { eager: true }) as Record<string, { default: ImageMetadata }>;
} catch {
  // Plain Node (tests) has no import.meta.glob.
}

/** Absolute address of a content image as built: SiteImage serves these from src/assets, not public/. */
export const imageUrl = (src: string, site: URL | string) => new URL(assets[`/src/assets/site-images${src}`]?.default.src ?? src, site).href;

/** schema.org JSON-LD text that cannot close its own <script>. */
export const ldJson = (data: object) => JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
