/**
 * Plugins: features a site admin switches on per site (Plugins page). Each one adds its own page to the sidebar.
 */
import { db } from "./db";
import { planOf, plansEnabled } from "./plans";

export const PLUGINS = [
  {
    id: "comments",
    name: "Comments",
    description: "Self-hosted comments for your Astro pages: sign-in with Google or GitHub, replies, likes, mentions, moderation and email notifications. Comments are stored in this CMS's own database.",
  },
  {
    id: "seo",
    name: "Gitupcms Marketing",
    description: "An AI SEO assistant: checks every page of the live site, tells you what to fix in plain words, and writes the fixes (titles, descriptions, share images, robots.txt, llms.txt). You approve each change before it is committed, and can undo it.",
  },
] as const;

export type PluginId = (typeof PLUGINS)[number]["id"];

const enabled = db.prepare("SELECT plugin FROM site_plugin WHERE owner = ? AND repo = ?");
const workspacesOf = db.prepare("SELECT workspace_id AS id FROM workspace_site WHERE owner = ? AND repo = ?");
/** Every plan has plugins (Preview too); only the Plan.plugins flag can switch them off. */
export const pluginsAllowed = (owner: string, repo: string) =>
  !plansEnabled() || (workspacesOf.all(owner, repo) as { id: string }[]).some((w) => planOf(w.id).plugins);
const on = db.prepare("INSERT OR IGNORE INTO site_plugin (owner, repo, plugin) VALUES (?, ?, ?)");
const off = db.prepare("DELETE FROM site_plugin WHERE owner = ? AND repo = ? AND plugin = ?");

export const enabledPlugins = (owner: string, repo: string) => new Set(!pluginsAllowed(owner, repo) ? [] : (enabled.all(owner, repo) as { plugin: string }[]).map((r) => r.plugin));
export const pluginEnabled = (owner: string, repo: string, id: PluginId) => enabledPlugins(owner, repo).has(id);
export const setPlugin = (owner: string, repo: string, id: PluginId, value: boolean) => void (value ? on : off).run(owner, repo, id);
export const isPlugin = (id: unknown): id is PluginId => PLUGINS.some((p) => p.id === id);
