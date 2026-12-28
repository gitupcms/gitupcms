/**
 * Scheduled site checks (Settings → Check the site: daily or weekly), in this server process: once an hour the
 * sites whose last check is older than their schedule are checked again, and their score goes into the history.
 * shortcut: a site checked on its local dev copy (localhost) is skipped, since no request is around to start
 * that copy; it's checked again from the Gitupcms Marketing page. A server with several processes would check twice.
 */
import { findingsOf } from "./checks.ts";
import { crawl } from "./crawl.ts";
import { dueRuns, keywords, saveRun } from "./store.ts";

const HOUR = 3_600_000;
const tick = async () => {
  for (const r of dueRuns()) {
    if (/^https?:\/\/(localhost|127\.|\[::1\])/.test(r.base)) continue;
    try {
      const run = await crawl(r.base);
      if (run.facts.length) saveRun(r.owner, r.repo, { ...run, ...findingsOf({ ...run, keywords: keywords(r.owner, r.repo) }) });
    } catch (e) {
      console.error(`Gitupcms Marketing scheduled check of ${r.owner}/${r.repo} failed:`, e);
    }
  }
};

const g = globalThis as { gitupcmsSeoSchedule?: ReturnType<typeof setInterval> };
if (!g.gitupcmsSeoSchedule) {
  g.gitupcmsSeoSchedule = setInterval(() => void tick(), HOUR);
  g.gitupcmsSeoSchedule.unref();
}
