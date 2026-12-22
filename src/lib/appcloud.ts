/** A site's app on the owner's Cloudflare account: database, files and keys. */
import { kitFiles, MIGRATIONS, pendingMigrations } from "./app.ts";
import { workerSecrets } from "./appsecrets.ts";
import { prepareApp, pushSecrets, workerName, type Binding } from "./cloudflare.ts";
import { readBlobs } from "./github.ts";
import type { Site } from "./site.ts";

const panelOrigin = () => new URL(process.env.BETTER_AUTH_URL || "http://localhost:4321").origin;

/** `changed`: files about to be published on top of the branch. */
export const prepareSiteApp = async (site: Site, token: string, changed: Map<string, string> = new Map(), migrate = true) => {
  const entries = site.tree.entries.filter((e) => e.type === "blob" && e.path.startsWith(MIGRATIONS));
  const inRepo = await readBlobs(site.octokit, site.owner, site.repo, entries);
  const kit = [...kitFiles()].map(([path, sql]) => [`src/${path}`, sql] as const).filter(([path]) => path.startsWith(MIGRATIONS));
  const files = new Map([...[...inRepo].map(([p, c]) => [p, c ?? ""] as const), ...kit, ...[...changed].filter(([path]) => path.startsWith(MIGRATIONS))]);
  const name = workerName(site.repo);
  const cloud = await prepareApp(token, name, (applied) => (migrate ? pendingMigrations(files, applied) : []));
  const secrets = workerSecrets(site, panelOrigin());
  await pushSecrets(token, cloud.account, name, secrets);
  const bindings: Binding[] = [
    { type: "d1", name: "DB", id: cloud.database },
    ...(cloud.bucket ? [{ type: "r2_bucket", name: "FILES", bucket_name: cloud.bucket }] : []),
    ...Object.entries(secrets).map(([key, text]) => ({ type: "secret_text", name: key, text })),
  ];
  return { ...cloud, bindings };
};
