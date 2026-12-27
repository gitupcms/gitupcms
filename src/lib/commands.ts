/**
 * The AI Editor's slash commands: everything the admin can do, from the chat.
 *  speed: a PageSpeed scan, then a fix per finding with that skill. seo: the site check, then that agent's fixes to approve.
 *  agent: the AI asks what it needs, reads the site and proposes operations (src/lib/adminops.ts); nothing runs before you confirm.
 *  local: a button of the editor itself.
 */
import { SEO_SKILLS, SPEED_SKILLS, type SkillId } from "./seo/skills.ts";

export type Command = { id: string; admin?: boolean } & (
  | { kind: "speed" | "seo"; skill: SkillId }
  | { kind: "agent"; /** What the AI is to do, in English. */ goal: string; skill?: SkillId }
  | { kind: "local" }
);
const agent = (id: string, goal: string, more: { admin?: boolean; skill?: SkillId } = {}): Command => ({ id, kind: "agent", goal, ...more });

export const COMMANDS: Command[] = [
  agent("new-post", "Write a new entry (a blog post unless they say otherwise) with the owner. End with an edit that creates its file.", { skill: "new-post" }),
  agent("posts", "Work on existing entries of a collection: find one, change its text or fields (an edit), publish or unpublish it (entries.draft), or delete it (entries.delete)."),
  agent("tasks", "Plan content on the task board: list tasks (tasks.list), suggest ideas for posts, add tasks with a day and a person (tasks.add), move, change or delete them. Moving a task to Published does not publish its entry: that is entries.draft."),
  agent("new-page", "Create a page: find out what it is for and which existing page it should look like (ask only for what the owner has not said), then write it as an edit that creates the file under src/pages, built from the site's own sections."),
  agent("menu", "Change menus: add, rename, move or remove links in the menu files (an edit; keep every language's file in step), choose which menu shows where, or which menus new entries join."),
  agent("media", "Manage the media library: find files, set title, alt text, caption and credit, make folders, move or delete files. Before deleting, check that nothing uses the file. New images are attached with the picture button of this chat."),
  { id: "pagespeed", kind: "speed", skill: "pagespeed" },
  ...SPEED_SKILLS.filter((s) => s !== "pagespeed").map((skill): Command => ({ id: skill === "web-quality-audit" ? "audit" : skill, kind: "speed", skill })),
  ...SEO_SKILLS.map((skill): Command => ({ id: skill, kind: "seo", skill })),
  agent("redirect", "Add, change or remove redirects from old addresses to pages, or add a 404 page.", { admin: true }),
  agent("comments", "Moderate comments: list them, approve, hide or mark as spam, block or unblock a commenter, change the comments settings, or add the comments component to the site."),
  agent("feedback", "Go through the feedback pins people left on the site: show the open ones, fix one with an edit, mark pins done or delete them."),
  agent("plugins", "Switch plugins on or off.", { admin: true }),
  agent("languages", "Languages of the site: which there are, add or remove one, the default, and the language switcher.", { admin: true }),
  agent("collections", "Content types: add a collection, change its fields, or remove one from the config (its files stay).", { admin: true }),
  agent("settings", "Site configuration: the website's address, the sitemap, how changes are published (directly or after a review), names of collections, SEO assistant settings, and the preview address.", { admin: true }),
  agent("locations", "Add location pages: ask for the country, the kind of area and the places, then locations.add.", { admin: true }),
  agent("rewrite", "Rewrite the whole site for a business: ask for its name, what it does, its services, phone, e-mail and address, then rewrite.start. It opens a pull request.", { admin: true }),
  agent("template-update", "Check whether the site's template has a newer version and update to it. It opens a pull request.", { admin: true }),
  agent("reviews", "Changes waiting for review: list them, say what each does, approve, publish or discard."),
  agent("actions", "Show the latest GitHub Actions runs and explain a failed one.", { admin: true }),
  agent("members", "People: who is in the workspace, invite someone with a role, cancel an invite or remove a member."),
  agent("open", "Open the admin screen the owner names. If it is unclear which, ask."),
  { id: "publish", kind: "local" },
  { id: "deploy", kind: "local" },
  { id: "help", kind: "local" },
];

/** "/pagespeed on mobile" → the command and the rest; null for normal text (also "/about page is wrong"). */
export const parseCommand = (text: string, allowed: Command[] = COMMANDS) => {
  const m = /^\/([a-z0-9-]+)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  const command = m && allowed.find((c) => c.id === m[1].toLowerCase());
  return command ? { command, rest: (m[2] ?? "").trim() } : null;
};

/** The commands to offer while one is typed: those starting with it first, then those containing it. */
export const matchCommands = (text: string, allowed: Command[], about: (id: string) => string) => {
  const m = /^\/([a-z0-9-]*)$/i.exec(text);
  if (!m) return [];
  const q = m[1].toLowerCase();
  const rank = (c: Command) => (c.id.startsWith(q) ? 0 : c.id.includes(q) ? 1 : about(c.id).toLowerCase().includes(q) ? 2 : 3);
  return allowed.filter((c) => rank(c) < 3).sort((a, b) => rank(a) - rank(b));
};
