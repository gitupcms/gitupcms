import type { APIContext, APIRoute } from "astro";
import { json } from "@/lib/api";
import { readAstroConfig } from "@/lib/configedit";
import { commitFiles, HttpError, readBlobs, type Change } from "@/lib/github";
import { astroConfig, readJson } from "@/lib/manage";
import { needsRebrand, rebrandable, rebrandSite } from "@/lib/rebrand";
import { ensureBranch, openPull } from "@/lib/review";
import { loadSite, requireAdmin } from "@/lib/site";
import { blobHash, MANIFEST, planUpdate, trackedFiles, type Manifest } from "@/lib/templateupdate";
import { listTemplates, templateFiles } from "@/lib/templates";

/** The site's manifest compared with its template's current files; null fields when there is nothing to compare. */
const load = async (ctx: APIContext) => {
  const site = await loadSite(ctx);
  requireAdmin(site);
  const saved = (await readJson(site, MANIFEST)).value as Manifest | null;
  // Sites made before manifests (or by hand) are left alone.
  if (!saved || typeof saved.template !== "string" || !saved.files || typeof saved.files !== "object") return { site, reason: "no-manifest" } as const;
  let manifest: Manifest = saved;
  if (!listTemplates().some((t) => t.id === manifest.template)) return { site, reason: "no-template" } as const;
  // Localized like the site was, to the languages it has now.
  const i18n = manifest.i18n ? readAstroConfig((await astroConfig(site)).source ?? "").i18n : null;
  const next = await templateFiles(manifest.template, i18n?.locales.length ? i18n : null);
  const repoFiles = new Map(site.tree.entries.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));
  // Files with their WuppyCMS names are compared under the new ones; the renames go into the same pull request.
  const renames: Change[] = [];
  if (needsRebrand(repoFiles.keys())) {
    const texts = await readBlobs(site.octokit, site.owner, site.repo, site.tree.entries.filter((e) => e.type === "blob" && rebrandable(e.path)));
    const done = rebrandSite(new Map([...texts].filter((f): f is [string, string] => f[1] != null)), manifest);
    manifest = done.manifest ?? manifest;
    for (const path of done.remove) repoFiles.delete(path), renames.push({ path, delete: true });
    for (const [path, text] of done.write) repoFiles.set(path, blobHash(text)), renames.push({ path, content: Buffer.from(text, "utf8").toString("base64") });
  }
  const plan = planUpdate({ manifest, repoFiles, newFiles: next.files });
  return { site, manifest, next, plan, renames, available: plan.update.length + plan.add.length + plan.remove.length > 0 };
};

/** `{ available, template, from, to, update, add, skipped, remove }`, or `{ available: false, reason }`. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const r = await load(ctx);
    if ("reason" in r) return { available: false, reason: r.reason };
    return { available: r.available, template: r.manifest.template, from: r.manifest.version, to: r.next.version, ...r.plan };
  });

const list = (paths: string[]) => paths.map((p) => `- \`${p}\``).join("\n");

/** Opens a pull request with the template's new version of every file the site never edited. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const r = await load(ctx);
    if ("reason" in r) throw new HttpError("This site has no template manifest, so it can't be updated from its template.", 400);
    if (!r.available) throw new HttpError("The site is up to date with its template.", 400);
    const { site, manifest, next, plan, renames } = r;
    const branch = `gitupcms/template-update-${next.version.slice(0, 7)}`;
    const open = await openPull(site, branch);
    if (open) return { review: { number: open.number, url: open.html_url } };

    const updated: Manifest = { ...manifest, version: next.version, files: trackedFiles([...next.files].map(([path, f]) => [path, f.hash])) };
    const planned = new Set([...plan.update, ...plan.add, ...plan.remove]);
    const inRepo = new Set(site.tree.entries.map((e) => e.path));
    const changes: Change[] = [
      ...renames.filter((c) => !planned.has(c.path)),
      ...[...plan.update, ...plan.add].map((path) => ({ path, content: next.files.get(path)!.content.toString("base64") })),
      ...plan.remove.filter((path) => inRepo.has(path)).map((path) => ({ path, delete: true as const })),
      { path: MANIFEST, content: Buffer.from(`${JSON.stringify(updated, null, 2)}\n`).toString("base64") },
    ];
    await ensureBranch(site, branch);
    await commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, message: `Update from the ${next.template.name} template (via Gitupcms)`, changes, author: site.author });
    const body = [
      `Updates this site to the latest **${next.template.name}** template. Files the site edited are left as they are.`,
      plan.update.length && `### Updated\n${list(plan.update)}`,
      plan.add.length && `### Added\n${list(plan.add)}`,
      plan.remove.length && `### Removed\n${list(plan.remove)}`,
      plan.skipped.length && `### Skipped\n${plan.skipped.map((s) => `- \`${s.path}\`: ${s.reason}`).join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 60000); // GitHub caps a pull request body at 65536 characters.
    const { data: pr } = await site.octokit.pulls.create({ owner: site.owner, repo: site.repo, head: branch, base: site.branch, title: `Update from the ${next.template.name} template (via Gitupcms)`, body });
    return { review: { number: pr.number, url: pr.html_url } };
  });
