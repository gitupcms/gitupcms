/**
 * What the AI Editor's commands can read and change in the admin. Every operation goes through the admin's own API
 * handler, so permissions, checks and commits are the same as on its screens. Reads run while the AI works; writes
 * only after the user confirms them. Passwords, keys, plans and deleting a workspace are not here: those screens are opened.
 */
import { createHash } from "node:crypto";
import type { APIContext, APIRoute } from "astro";
import { astroConfig, locationsFile, MENU_SETTINGS, menuFiles, readJson } from "./manage";
import { HttpError, readBlobs } from "./github";
import { readRedirects } from "./redirects";
import type { Site } from "./site";
import { isEditable, previewUrl } from "./visual";
import { STAGES } from "./taskboard";
import { findManagedWorkspace, listInvites, listMembers, sitePeople } from "./workspaces";
import * as comments from "@/plugins/comments/api/admin";
import * as config from "@/pages/api/[owner]/[repo]/[branch]/config";
import * as deploy from "@/pages/api/[owner]/[repo]/[branch]/deploy";
import * as entries from "@/pages/api/[owner]/[repo]/[branch]/entries";
import * as feedback from "@/pages/api/[owner]/[repo]/[branch]/feedback";
import * as locations from "@/pages/api/[owner]/[repo]/[branch]/locations";
import * as media from "@/pages/api/[owner]/[repo]/[branch]/media";
import * as menus from "@/pages/api/[owner]/[repo]/[branch]/menus";
import * as pages from "@/pages/api/[owner]/[repo]/[branch]/pages";
import * as plugins from "@/pages/api/[owner]/[repo]/[branch]/plugins";
import * as redirects from "@/pages/api/[owner]/[repo]/[branch]/redirects";
import * as review from "@/pages/api/[owner]/[repo]/[branch]/review";
import * as rewrite from "@/pages/api/[owner]/[repo]/[branch]/rewrite";
import * as tasks from "@/pages/api/[owner]/[repo]/[branch]/tasks";
import * as seo from "@/pages/api/[owner]/[repo]/[branch]/seo";
import * as templateUpdate from "@/pages/api/[owner]/[repo]/[branch]/template-update";
import * as preview from "@/pages/api/[owner]/[repo]/[branch]/visual/preview";
import * as invites from "@/pages/api/workspaces/[workspace]/invites";
import * as members from "@/pages/api/workspaces/[workspace]/members";

type Input = Record<string, any>;
type Api = (route: APIRoute, body?: unknown, options?: { method?: string; query?: Record<string, string>; params?: Record<string, string> }) => Promise<any>;
/** `private`: shown to the user, never sent to the AI (an invite link). */
type Result = { data: unknown; private?: string };
export type Op = {
  /** Its input, for the AI. */
  about: string;
  write?: boolean;
  /** Can't be taken back (there is no commit to undo). */
  final?: boolean;
  run: (api: Api, site: Site, input: Input) => Promise<unknown>;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const need = (input: Input, key: string) => {
  const v = text(input[key]);
  if (!v) throw new HttpError(`"${key}" is missing.`, 400);
  return v;
};
/** People's addresses stay here: the AI sees enough to tell them apart. */
export const maskEmail = (email: string) => email.replace(/^(.{0,2})[^@]*(@.*)$/, "$1***$2");
const inviteId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 8);
const workspaceOf = (site: Site) => {
  const id = site.member?.workspaceId ?? site.user.id;
  if (!findManagedWorkspace(site.user.id, id)) throw new HttpError("You can't manage this workspace.", 403);
  return id;
};
const TASK_FIELDS = ["title", "note", "stage", "collection", "planned", "assignee"];
const only = (input: Input, keys: string[]) => Object.fromEntries(keys.filter((k) => k in input).map((k) => [k, input[k]]));
const entrySha = (site: Site, input: Input) => {
  const c = site.getCollection(need(input, "collection"));
  const sha = site.sha(`${c.path}/${need(input, "slug")}`);
  if (!sha) throw new HttpError(`"${input.slug}" is not in ${c.name}.`, 404);
  return sha;
};
const saveRedirects = async (api: Api, site: Site, change: (list: Input[]) => Input[]) => {
  if (!site.canAdmin) throw new HttpError(site.t("site.err.admin"), 403);
  const { path, source } = await astroConfig(site);
  const list = source == null ? [] : readRedirects(source).redirects;
  return (await api(redirects.POST, { sha: path ? site.sha(path) : null, redirects: change(list) })).redirects;
};

export const OPS: Record<string, Op> = {
  // Reading
  "entries.list": {
    about: "{collection, search?}: entries with slug, title, date, draft",
    run: async (_api, site, i) => {
      const c = site.getCollection(need(i, "collection"));
      const q = text(i.search).toLowerCase();
      const date = c.fields.find((f) => f.type === "date")?.name;
      const all = (await site.listEntries(c)).map((e) => ({ slug: e.slug, title: String(e.data[c.primary] ?? ""), date: date ? e.data[date] : undefined, draft: e.data.draft }));
      return { path: c.path, entries: all.filter((e) => !q || `${e.slug} ${e.title}`.toLowerCase().includes(q)).slice(0, 150) };
    },
  },
  "file.read": {
    about: "{path}: a file of the site (src/…, public/… or astro.config)",
    run: async (_api, site, i) => {
      const path = need(i, "path");
      if (!isEditable(path) && !/^astro\.config\.(m?[jt]s|cjs)$/.test(path)) throw new HttpError("This file can't be read here.", 400);
      const entry = site.tree.entries.find((e) => e.type === "blob" && e.path === path);
      if (!entry) throw new HttpError(`${path} is not in the site.`, 404);
      return (await readBlobs(site.octokit, site.owner, site.repo, [entry])).get(path);
    },
  },
  "menus.read": {
    about: "{}: every menu file, where each menu shows, and the menus new entries join",
    run: async (_api, site) => {
      const loc = locationsFile(site);
      const files = await Promise.all(menuFiles(site).map(async (path) => ({ path, menus: (await readJson(site, path)).value })));
      return { files, locations: loc && (await readJson(site, loc.path)).value, autoAdd: (await readJson(site, MENU_SETTINGS)).value?.autoAdd ?? [] };
    },
  },
  "redirects.list": { about: "{}", run: async (_api, site) => readRedirects((await astroConfig(site)).source ?? "") },
  "comments.list": {
    about: '{status?: "PENDING"|"APPROVED"|"SPAM"|"DELETED", search?, page?}',
    run: async (api, _site, i) => {
      const r = await api(comments.POST, { action: "list", ...only(i, ["status", "search", "page"]) });
      return JSON.parse(JSON.stringify(r, (k, v) => (/email/i.test(k) && typeof v === "string" ? maskEmail(v) : /^(image|ip|userAgent)$/i.test(k) ? undefined : v)));
    },
  },
  "comments.settings": {
    about: "{}: the current settings",
    run: async (api) => JSON.parse(JSON.stringify(await api(comments.POST, { action: "settings" }), (k, v) => (/email/i.test(k) && typeof v === "string" ? maskEmail(v) : /^(smtp.*|signIn|key)$/i.test(k) ? undefined : v))),
  },
  "feedback.list": { about: "{}: pins with id, page path, note, status", run: async (api) => (await api(feedback.POST, { action: "list" })).pins.slice(0, 100).map((p: Input) => only(p, ["id", "path", "snippet", "note", "author", "status"])) },
  "tasks.list": {
    about: "{}: the content task board: tasks with number n, title, note, stage, collection, slug of the entry, planned day, assignee id; and the people to assign",
    run: async (api, site) => ({ tasks: (await api(tasks.POST, { action: "list" })).tasks.slice(0, 200).map((t: Input) => only(t, ["n", "title", "note", "stage", "collection", "slug", "planned", "assignee", "assigneeName"])), people: sitePeople(site.member?.workspaceId ?? site.user.id, site.owner, site.repo).map((p) => ({ id: p.id, name: p.name.includes("@") ? maskEmail(p.name) : p.name })) }),
  },
  "reviews.list": { about: "{}: open reviews with their branch", run: (api) => api(review.GET, undefined, { method: "GET" }) },
  "media.list": {
    about: "{media, search?, unused?: true}: files with path, folder, size, title, alt and where they are used",
    run: async (api, _site, i) => {
      const r = await api(media.GET, undefined, { method: "GET", query: { media: need(i, "media") } });
      const q = text(i.search).toLowerCase();
      const files = (r.items as Input[]).filter((f: Input) => (!q || `${f.path} ${f.title} ${f.alt}`.toLowerCase().includes(q)) && (!i.unused || !f.usedIn.length));
      return { count: files.length, folders: r.folders, files: files.slice(0, 120).map((f: Input) => ({ ...only(f, ["path", "folder", "size", "title", "alt"]), usedIn: f.usedIn.length })) };
    },
  },
  "config.read": {
    about: "{}: website address, languages, collections with fields, publishing, sitemap",
    run: async (api) => {
      const c = await api(config.GET, undefined, { method: "GET" });
      const slim = (f: Input): Input => ({ ...only(f, ["name", "type", "required", "options", "collection", "default"]), ...(f.fields ? { fields: f.fields.map(slim) } : {}), ...(f.of ? { of: slim(f.of) } : {}) });
      return {
        site: c.site,
        i18n: c.i18n,
        detectedI18n: c.detectedI18n,
        languageSwitcher: c.i18nKit,
        settings: { sitemap: c.settings.sitemap, publishing: c.settings.publishing, labels: c.settings.labels },
        collections: c.collections.map((x: Input) => ({ ...only(x, ["name", "kind", "base", "pattern", "file", "single", "editable", "reason", "entries"]), fields: x.fields.map(slim) })),
      };
    },
  },
  "seo.state": {
    about: "{}: score, issues by kind, changes waiting for approval (ids), the last applied ones, settings",
    run: async (api) => {
      const s = await api(seo.POST, { action: "state" });
      const kinds = new Map<string, number>();
      for (const f of s.run?.findings ?? []) kinds.set(`${f.severity}: ${f.title}`, (kinds.get(`${f.severity}: ${f.title}`) ?? 0) + 1);
      const short = (c: Input) => ({ ...only(c, ["id", "kind", "url", "target", "note"]), after: String(c.after).slice(0, 200) });
      return { score: s.run?.score ?? null, checked: s.run?.at ?? null, issues: Object.fromEntries(kinds), waiting: s.proposed.map(short), applied: s.log.filter((c: Input) => c.status === "applied").slice(0, 20).map(short), settings: s.settings, crawlers: s.files.bots };
    },
  },
  "actions.list": {
    about: "{}: the latest GitHub Actions runs",
    run: async (_api, site) => {
      if (!site.canAdmin) throw new HttpError(site.t("site.err.admin"), 403);
      const { data } = await site.octokit.actions.listWorkflowRunsForRepo({ owner: site.owner, repo: site.repo, branch: site.branch, per_page: 10 });
      return Promise.all(
        data.workflow_runs.map(async (r, n) => {
          const failed = r.conclusion === "failure" && n < 3 ? (await site.octokit.actions.listJobsForWorkflowRun({ owner: site.owner, repo: site.repo, run_id: r.id })).data.jobs.filter((j) => j.conclusion === "failure").map((j) => ({ job: j.name, step: j.steps?.find((s) => s.conclusion === "failure")?.name })) : undefined;
          return { title: r.display_title, workflow: r.name, status: r.status, conclusion: r.conclusion, started: r.run_started_at, url: r.html_url, failed };
        }),
      );
    },
  },
  "members.list": {
    about: "{}: members and open invites",
    run: async (_api, site) => {
      const id = workspaceOf(site);
      return {
        members: listMembers(id).map((m) => ({ userId: m.userId, name: m.name, email: maskEmail(m.email), role: m.role, sites: m.sites ?? "all" })),
        invites: listInvites(id).map((v) => ({ id: inviteId(v.token), role: v.role, sites: v.sites ?? "all", expires: new Date(v.expiresAt).toISOString() })),
      };
    },
  },
  "template.check": { about: "{}: whether the site's template has an update", run: (api) => api(templateUpdate.GET, undefined, { method: "GET" }) },
  "deploy.status": { about: "{}: the last deploy", run: async (api, site) => ({ deploy: await api(deploy.GET, undefined, { method: "GET" }), address: await previewUrl(site) }) },
  "job.status": {
    about: '{kind: "locations"|"rewrite", job}: progress of a started job',
    run: (api, _site, i) => api((i.kind === "rewrite" ? rewrite : locations).GET, undefined, { method: "GET", query: { job: need(i, "job") } }),
  },

  // Changing
  "entries.draft": { write: true, about: "{collection, slug, draft: true|false}: unpublish or publish an entry", run: (api, site, i) => api(entries.PATCH, { ...only(i, ["collection", "slug", "draft"]), sha: entrySha(site, i) }, { method: "PATCH" }) },
  "entries.delete": { write: true, about: "{collection, slug}", run: (api, site, i) => api(entries.DELETE, { ...only(i, ["collection", "slug"]), sha: entrySha(site, i) }, { method: "DELETE" }) },
  "pages.create": { write: true, about: "{name, slug, from: an existing static src/pages/….astro}: an empty page with that page's layout (prefer an edit that writes the whole page)", run: (api, _site, i) => api(pages.POST, { create: only(i, ["name", "slug", "from"]) }) },
  "menus.settings": {
    write: true,
    about: '{locations?: {"header": "main"}, autoAdd?: ["main"]}: which menu shows at a location, and the menus new entries join',
    run: async (api, site, i) => {
      const loc = locationsFile(site);
      const now = loc && (await readJson(site, loc.path)).value;
      const next = Object.fromEntries(Object.entries(i.locations ?? {}).map(([k, menu]) => [k, { menu }]));
      return api(menus.POST, {
        ...(i.locations && loc ? { locations: { sha: site.sha(loc.path) ?? null, value: { ...now, ...next } } } : {}),
        ...(Array.isArray(i.autoAdd) ? { autoAdd: { sha: site.sha(MENU_SETTINGS) ?? null, value: i.autoAdd } } : {}),
      });
    },
  },
  "redirects.add": {
    write: true,
    about: "{from: \"/old/\", to: \"/new/\", status?: 301|302}: adds one, or replaces the one from the same address",
    run: (api, site, i) => saveRedirects(api, site, (list) => [...list.filter((r) => r.from !== i.from), { from: need(i, "from"), to: need(i, "to"), status: Number(i.status) || 301 }]),
  },
  "redirects.remove": {
    write: true,
    about: "{from}",
    run: (api, site, i) =>
      saveRedirects(api, site, (list) => {
        const rest = list.filter((r) => r.from !== need(i, "from"));
        if (rest.length === list.length) throw new HttpError(`There is no redirect from ${i.from}.`, 404);
        return rest;
      }),
  },
  "redirects.create404": { write: true, about: "{}: adds a plain 404 page", run: (api) => api(redirects.POST, { action: "create404" }) },
  "plugins.set": { write: true, about: '{plugin: "comments"|"seo", enabled}', run: (api, _site, i) => api(plugins.POST, only(i, ["plugin", "enabled"])) },
  "comments.moderate": { write: true, about: '{ids: [], status: "PENDING"|"APPROVED"|"SPAM"|"DELETED"}', run: (api, _site, i) => api(comments.POST, { action: "moderate", ...only(i, ["ids", "status"]) }) },
  "comments.ban": { write: true, about: "{id: the commenter's id, banned: true|false}", run: (api, _site, i) => api(comments.POST, { action: i.banned === false ? "unban" : "ban", id: need(i, "id") }) },
  "comments.save": {
    write: true,
    about: '{domain?, allowedOrigins?: [], autoApprove?, theme?: "AUTO"|"LIGHT"|"DARK", primaryColor?: "#rrggbb", radius?: 0-24, emailEnabled?}',
    run: async (api, _site, i) => (await api(comments.POST, { action: "saveSettings", settings: only(i, ["domain", "allowedOrigins", "autoApprove", "theme", "primaryColor", "radius", "emailEnabled"]) }), { saved: true }),
  },
  "comments.install": { write: true, about: "{}: adds the comments component's file to the site", run: (api) => api(comments.POST, { action: "install" }) },
  "feedback.done": { write: true, about: "{id, done: true|false}", run: (api, _site, i) => api(feedback.POST, { action: "status", id: i.id, status: i.done === false ? "open" : "done" }) },
  "feedback.delete": { write: true, final: true, about: "{id}", run: (api, _site, i) => api(feedback.POST, { action: "delete", id: i.id }) },
  "tasks.add": { write: true, about: `{title, note?, stage?: ${STAGES.join("|")}, collection?, planned?: YYYY-MM-DD, assignee?: person id}: a new content task`, run: async (api, _site, i) => ({ n: (await api(tasks.POST, { ...only(i, TASK_FIELDS), action: "add" })).n }) },
  "tasks.update": { write: true, about: "{n, title?, note?, stage?, collection?, planned?, assignee?}: changes a content task; an empty value clears a field", run: async (api, _site, i) => (await api(tasks.POST, { ...only(i, ["n", ...TASK_FIELDS]), action: "update" }), {}) },
  "tasks.delete": { write: true, final: true, about: "{n}: deletes a content task (its entry stays)", run: async (api, _site, i) => (await api(tasks.POST, { action: "delete", n: i.n }), {}) },
  "reviews.approve": { write: true, about: "{branch}", run: (api, _site, i) => api(review.POST, { action: "approve", branch: need(i, "branch") }) },
  "reviews.publish": { write: true, about: "{branch}", run: (api, _site, i) => api(review.POST, { action: "publish", branch: need(i, "branch") }) },
  "reviews.discard": { write: true, final: true, about: "{branch}", run: (api, _site, i) => api(review.POST, { action: "discard", branch: need(i, "branch") }) },
  "media.details": {
    write: true,
    about: "{media, path, title?, alt?, caption?, credit?, folder?}: details of a file; a folder moves it",
    run: async (api, _site, i) => {
      // The screen sends every field; one left out here keeps its value.
      const all = await api(media.GET, undefined, { method: "GET", query: { media: need(i, "media") } });
      const now = all.items.find((f: Input) => f.path === i.path) ?? {};
      return api(media.PATCH, { ...only(now, ["title", "alt", "caption", "credit"]), ...only(i, ["media", "path", "title", "alt", "caption", "credit", "folder"]) }, { method: "PATCH" });
    },
  },
  "media.folder": { write: true, about: "{media, folder}: a new folder", run: (api, _site, i) => api(media.PUT, only(i, ["media", "folder"]), { method: "PUT" }) },
  "media.delete": { write: true, about: "{media, paths: []}", run: (api, _site, i) => api(media.DELETE, only(i, ["media", "paths"]), { method: "DELETE" }) },
  "config.save": {
    write: true,
    about:
      '{site?: "https://…", i18n?: {locales: [], defaultLocale, prefixDefaultLocale}, i18nKit?: true (adds the language switcher), upsert?: [collection as config.read shows it, with all its fields: {name, kind: "glob", base, pattern, fields: [{name, type: "string"|"text"|"number"|"boolean"|"date"|"image"|"select"|"reference"|"object"|"list", required, options?, collection?, fields?, of?}]}], remove?: [names], localize?: [collections whose entries move into the default language\'s folder], settings?: {sitemap?, publishing?: {mode: "direct"|"review", requireApproval}, labels?: {name: {label, description}}}}. Send only what changes; upsert replaces the whole field list',
    run: async (api, _site, i) => {
      const now = await api(config.GET, undefined, { method: "GET" });
      // A field left as it was keeps its own source (validation the form doesn't know).
      const upsert = Array.isArray(i.upsert)
        ? i.upsert.map((c: Input) => {
            const old = now.collections.find((x: Input) => x.name === c?.name);
            return { ...(old ? only(old, ["kind", "base", "pattern", "file", "part", "single", "reader"]) : {}), ...c, fields: (c?.fields ?? old?.fields ?? []).map((f: Input) => ({ ...f, expr: old?.fields.find((o: Input) => o.name === f?.name)?.expr })) };
          })
        : undefined;
      const s = i.settings;
      return api(config.POST, {
        ...only(i, ["site", "i18n", "i18nKit", "remove", "localize"]),
        ...(upsert ? { upsert } : {}),
        ...(s ? { settings: { ...now.settings, ...only(s, ["sitemap"]), labels: { ...now.settings.labels, ...s.labels }, publishing: { ...now.settings.publishing, ...s.publishing } } } : {}),
        shas: now.shas,
      });
    },
  },
  "preview.set": { write: true, about: "{url: \"https://…\" or null}: the address the editor previews", run: (api, _site, i) => api(preview.PUT, { previewUrl: i.url ?? null }, { method: "PUT" }) },
  "seo.approve": { write: true, about: "{ids: []}: applies changes that wait for approval", run: (api, _site, i) => api(seo.POST, { action: "approve", ids: i.ids }) },
  "seo.reject": { write: true, about: "{ids: []}", run: (api, _site, i) => api(seo.POST, { action: "reject", ids: i.ids }) },
  "seo.undo": { write: true, about: "{id}: takes back an applied change", run: (api, _site, i) => api(seo.POST, { action: "undo", id: i.id }) },
  "seo.crawlers": { write: true, about: '{group: "search"|"assistants"|"training", allow}: lets AI crawlers in or keeps them out', run: (api, _site, i) => api(seo.POST, { action: "bots", ...only(i, ["group", "allow"]) }) },
  "seo.settings": {
    write: true,
    about: '{approval?: "ask"|"auto", brief?: about the business, schedule?: "off"|"daily"|"weekly"}',
    run: async (api, _site, i) => api(seo.POST, { action: "settings", settings: { ...(await api(seo.POST, { action: "state" })).settings, ...only(i, ["approval", "brief", "schedule"]) } }),
  },
  "locations.add": {
    write: true,
    about: '{country: "TR", areaType: e.g. TR il|ilce|mahalle, US state|county|city, DE bundesland|landkreis|stadt, parent?, places: ["…"]}: starts a job that ends in a pull request',
    run: (api, _site, i) => api(locations.POST, { geoPages: only(i, ["country", "areaType", "parent", "places"]) }),
  },
  "rewrite.start": {
    write: true,
    about: "{business: {name, field, services: [], description, phone, email, address}, country}: starts a job that ends in a pull request",
    run: (api, _site, i) => api(rewrite.POST, only(i, ["business", "country"])),
  },
  "template.update": { write: true, about: "{}: opens a pull request with the template's new version", run: (api) => api(templateUpdate.POST, {}) },
  "members.invite": {
    write: true,
    about: '{role: "admin"|"reviewer"|"editor"|"viewer", days: 1-30, sites?: ["owner/repo"] (left out: this site only)}: makes an invite link',
    run: async (api, site, i) => {
      const r = await api(invites.POST, { role: i.role, days: Number(i.days) || 7, sites: Array.isArray(i.sites) ? i.sites : [`${site.owner}/${site.repo}`] }, { params: { workspace: workspaceOf(site) } });
      return { data: { created: inviteId(r.token) }, private: `/invite/${r.token}` } satisfies Result;
    },
  },
  "members.revoke": {
    write: true,
    final: true,
    about: "{id: the invite's id}",
    run: async (api, site, i) => {
      const workspace = workspaceOf(site);
      const token = listInvites(workspace).find((v) => inviteId(v.token) === i.id)?.token;
      if (!token) throw new HttpError("There is no such invite.", 404);
      await api(invites.DELETE, { token }, { method: "DELETE", params: { workspace } });
      return { revoked: i.id };
    },
  },
  "members.remove": { write: true, final: true, about: "{userId}: they lose access right away", run: (api, site, i) => api(members.DELETE, { userId: need(i, "userId") }, { method: "DELETE", params: { workspace: workspaceOf(site) } }) },
};

/** Runs one operation as the signed-in user. */
export const runOp = async (ctx: APIContext, site: Site, name: string, input: unknown): Promise<Result> => {
  const op = Object.hasOwn(OPS, name) ? OPS[name] : null;
  if (!op) throw new HttpError(`Unknown operation "${name}".`, 400);
  const api: Api = async (route, body, { method = "POST", query, params } = {}) => {
    const url = new URL(ctx.url);
    url.search = new URLSearchParams(query).toString();
    const request = new Request(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    // The admin's handlers read these four only.
    const res = (await route({ params: { ...ctx.params, ...params }, locals: ctx.locals, url, request } as unknown as APIContext)) as Response;
    const json = await res.json().catch(() => ({ error: "Unexpected response." }));
    if (!res.ok) throw new HttpError(json.error ?? "Unexpected response.", res.status);
    return json.data;
  };
  const out = await op.run(api, site, input && typeof input === "object" ? (input as Input) : {});
  return out && typeof out === "object" && "private" in out ? (out as Result) : { data: out ?? null };
};

/** What the AI is told about the site before it reads anything. */
export const siteBrief = (site: Site, plugins: Set<string>) => {
  const blobs = site.tree.entries.filter((e) => e.type === "blob");
  return JSON.stringify({
    site: site.name,
    plugins: [...plugins],
    publishing: site.config.publishing.mode,
    may: { edit: site.canEdit, admin: site.canAdmin, review: site.canReview },
    pages: blobs.filter((e) => /^src\/pages\/.*\.(astro|mdx?)$/.test(e.path)).map((e) => e.path).slice(0, 80),
    collections: site.schema.collections.map((c) => ({ name: c.name, label: c.label, path: c.path, title: c.primary, data: !!c.data, fields: c.fields.map((f) => `${f.name}: ${f.type}${f.required ? "" : "?"}`).slice(0, 30), entries: blobs.filter((e) => e.path.startsWith(`${c.path}/`)).length, languages: [...new Set(blobs.filter((e) => e.path.startsWith(`${c.path}/`)).map((e) => e.path.slice(c.path.length + 1).split("/")).filter((p) => p.length > 1).map((p) => p[0]))].slice(0, 12) })),
    media: site.schema.media.map((m) => m.name),
  });
};
