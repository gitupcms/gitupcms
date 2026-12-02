/** Service-area pages are content, not code: a site that doesn't want them starts without the folder. */
import { rmSync } from "node:fs";
import { join } from "node:path";

/** Keeps the template's `src/content/locations` when `on`, removes it when off (missing is fine). */
export const dropGeoPages = (dir: string, on: boolean) =>
  on ? undefined : rmSync(join(dir, "src", "content", "locations"), { recursive: true, force: true });
