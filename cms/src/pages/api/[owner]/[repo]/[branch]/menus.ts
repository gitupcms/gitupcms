import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { commitFiles, HttpError, readBlobs } from "@/lib/github";
import { materialize, relocate, toLocations, type Locations, type Menus } from "@/lib/menulocations";
import { commitForReview, reviewMode } from "@/lib/review";
import { blobSha, locationsFile, MENU_SETTINGS, menuFiles, readJson } from "@/lib/manage";
import { loadSite, requireEditor } from "@/lib/site";

const text = (v: unknown, name: string, max = 500) => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new HttpError(`Every menu item needs a ${name}.`, 400);
  return v.trim();
};
const link = (v: unknown) => {
  const url = text(v, "link");
  if (!/^(\/|#|https?:\/\/|mailto:|tel:)/.test(url)) throw new HttpError(`"${url}" is not a link: start it with /, #, https://, mailto: or tel:.`, 400);
  return url;
};
/** Label and link checked; other keys a theme uses (e.g. `type`) are kept as they are. */
const item = (v: any, depth: number): any => {
  if (!v || typeof v !== "object") throw new HttpError("Invalid menu item.", 400);
  const out = { ...v, label: text(v.label, "label", 200), href: link(v.href) };
  if (v.children === undefined) return out;
  // Three levels: a service menu's services carry their sub-services.
  if (depth > 1 || !Array.isArray(v.children)) throw new HttpError("Submenus go two levels deep.", 400);
  out.children = v.children.map((c: unknown) => item(c, depth + 1));
  if (!out.children.length) delete out.children;
  return out;
};

const KEY = /^[A-Za-z][\w-]{0,40}$/;
const record = (v: unknown, what: string) => {
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).length > 50) throw new HttpError(`Invalid ${what}.`, 400);
  return Object.entries(v);
};

const locationsOf = (v: unknown) =>
  Object.fromEntries(
    record(v, "locations").map(([key, l]: [string, any]) => {
      const menu = typeof l?.menu === "string" ? l.menu : "";
      if (!KEY.test(key) || (menu && !KEY.test(menu))) throw new HttpError(`Invalid location "${key}".`, 400);
      return [key, { menu }];
    }),
  );
const fileText = (data: unknown) => `${JSON.stringify(data, null, 2)}\n`;

const object = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : null);

/**
 * Saves any of: { menus: { path, sha, value: { main: [...] } } } (one language's menu file),
 * { autoAdd: { sha, value: ["main"] } } (the CMS's menu settings file) and { locations: { sha, value: { header: { menu: "main" } } } }
 * (the display locations file; for a theme that doesn't read it, every menu file's location keys are refilled, menulocations.ts).
 * All in one commit (or one review); returns each file's new sha for the next save's conflict check.
 */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const loc = locationsFile(site);
    if (!loc) throw new HttpError("This site has no menus.", 400);
    const checkSha = (path: string, sha: unknown) => {
      if ((sha ?? null) !== (site.sha(path) ?? null)) throw new HttpError(`${path} changed on GitHub since you opened it. Reload and try again.`, 409);
    };
    const writes = new Map<string, string>();
    /** Menu files written, with their content. */
    const menuWrites = new Map<string, Menus>();
    const writeMenus = (path: string, menus: Menus) => (menuWrites.set(path, menus), writes.set(path, fileText(menus)));

    let edited: { path: string; menus: Menus } | null = null;
    if (body.menus) {
      const path = String(body.menus.path ?? "");
      if (!menuFiles(site).includes(path)) throw new HttpError("Unknown menu file.", 400);
      checkSha(path, body.menus.sha);
      edited = {
        path,
        menus: Object.fromEntries(
          record(body.menus.value, "menus").map(([key, items]) => {
            if (!KEY.test(key) || !Array.isArray(items) || items.length > 200) throw new HttpError(`Invalid menu "${key}".`, 400);
            return [key, items.map((i) => item(i, 0))];
          }),
        ),
      };
    }

    let autoAdd: string[] | null = null;
    if (body.autoAdd) {
      checkSha(MENU_SETTINGS, body.autoAdd.sha);
      autoAdd = Array.isArray(body.autoAdd.value) ? [...new Set<string>(body.autoAdd.value.map(String))].filter((k) => KEY.test(k)).slice(0, 50) : [];
      writes.set(MENU_SETTINGS, fileText({ ...object((await readJson(site, MENU_SETTINGS)).value), autoAdd }));
    }

    let locations: Locations | null = null;
    if (body.locations) {
      checkSha(loc.path, body.locations.sha);
      locations = locationsOf(body.locations.value);
    }
    if (!loc.theme && locations) {
      // Every language's location keys follow the new locations; the edited file joins with its new links.
      const paths = menuFiles(site);
      const texts = await readBlobs(site.octokit, site.owner, site.repo, site.tree.entries.filter((e) => paths.includes(e.path)));
      const parsed = paths.flatMap((path) => {
        if (path === edited?.path) return [edited];
        try {
          const menus = object(JSON.parse(texts.get(path) ?? ""));
          return menus ? [{ path, menus: menus as Menus }] : [];
        } catch {
          return [];
        }
      });
      let result;
      try {
        result = relocate(parsed.map((f) => f.menus), toLocations((await readJson(site, loc.path)).value), locations);
      } catch (e: any) {
        throw new HttpError(e.message, 400);
      }
      locations = result.locs;
      parsed.forEach((f, i) => (f === edited || fileText(result.files[i]) !== texts.get(f.path)) && writeMenus(f.path, result.files[i]));
    } else if (edited) {
      writeMenus(edited.path, loc.theme ? edited.menus : materialize(edited.menus, toLocations((await readJson(site, loc.path)).value)));
    }
    if (locations) writes.set(loc.path, fileText(locations));
    if (!writes.size) throw new HttpError("Nothing to save.", 400);

    const files = [...writes.keys()];
    const message = files.length === 1 ? `Update ${files[0]} (via Gitupcms)` : "Update menus (via Gitupcms)";
    const commit = (branch: string) =>
      commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, author: site.author, message, changes: files.map((path) => ({ path, content: Buffer.from(writes.get(path)!).toString("base64") })) });
    // In review mode the branch keeps its files, so the old shas stay current.
    const review = reviewMode(site) ? await commitForReview(site, "menus", message, commit) : (await commit(site.branch), null);
    const sha = (path: string) => (review ? (site.sha(path) ?? null) : blobSha(writes.get(path)!));
    return {
      review,
      saved: files,
      files: [...menuWrites].map(([path, menus]) => ({ path, sha: sha(path), menus })),
      autoAdd: autoAdd && { sha: sha(MENU_SETTINGS), value: autoAdd },
      locations: locations && { sha: sha(loc.path), value: locations },
    };
  });
