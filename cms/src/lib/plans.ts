/**
 * Plans: what a workspace may do on app.gitupcms.com. Off unless PLANS=1, so a self-hosted CMS has no limits.
 * shortcut: no payments yet, the owner picks a plan in Settings → Plan; add a checkout before charging.
 */
import { db } from "./db.ts";

export const PLANS = {
  preview: { name: "Preview", price: 0, per: "", blurb: "Explore Gitupcms on one real site", sites: 1, people: Infinity, publish: false, plugins: false, roles: true, clients: false, extra: null },
  solo: { name: "Solo", price: 4.99, per: "/site/mo", blurb: "One person running their own sites", sites: Infinity, people: 1, publish: true, plugins: true, roles: false, clients: false, extra: "+$4.99" },
  team: { name: "Team", price: 9.99, per: "/site/mo", blurb: "Everyone on the team, with reviews and roles", sites: Infinity, people: Infinity, publish: true, plugins: true, roles: true, clients: false, extra: "+$9.99" },
  agency: { name: "Agency", price: 24.99, per: "/mo", blurb: "5 sites included, +$2.99 for each one after", sites: Infinity, people: Infinity, publish: true, plugins: true, roles: true, clients: true, extra: "+$2.99/site" },
} as const;
export type PlanId = keyof typeof PLANS;
export type Plan = (typeof PLANS)[PlanId];
export const isPlan = (value: unknown): value is PlanId => typeof value === "string" && value in PLANS;

export const plansEnabled = () => process.env.PLANS === "1";

const fresh = !db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'workspace_plan'").get();
db.exec(`CREATE TABLE IF NOT EXISTS workspace_plan (
  workspace_id TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
)`);
// Workspaces made before plans existed keep everything they had.
if (fresh && db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'account'").get()) db.exec("INSERT OR IGNORE INTO workspace_plan (workspace_id, plan) SELECT DISTINCT userId, 'agency' FROM account WHERE providerId = 'github'");

const get = db.prepare("SELECT plan FROM workspace_plan WHERE workspace_id = ?");
const put = db.prepare("INSERT INTO workspace_plan (workspace_id, plan) VALUES (?, ?) ON CONFLICT (workspace_id) DO UPDATE SET plan = excluded.plan, updated_at = unixepoch()");

/** The workspace's plan id; new workspaces start on Preview. */
export const planId = (workspaceId: string): PlanId => {
  const plan = (get.get(workspaceId) as { plan: string } | undefined)?.plan;
  return isPlan(plan) ? plan : "preview";
};
/** What the workspace may do: everything when plans are off. */
export const planOf = (workspaceId: string): Plan => (plansEnabled() ? PLANS[planId(workspaceId)] : PLANS.agency);
export const setPlan = (workspaceId: string, plan: PlanId) => void put.run(workspaceId, plan);

/** A 402 with the plan that unlocks it, for the API's error message. */
export const upgradeMessage = (what: string, plan: PlanId) => `${what} needs the ${PLANS[plan].name} plan or higher. Pick a plan in Settings → Plan.`;
