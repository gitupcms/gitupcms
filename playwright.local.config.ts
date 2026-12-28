import { join } from "node:path";
import { tmpdir } from "node:os";
import { defineConfig } from "@playwright/test";

// `pnpm e2e:local`: signed-in flows that write, against a local CMS with its own empty database and a stand-in for
// GitHub (e2e/local/github.mjs). Needs no account and touches no real site.
// The config is read again in each worker, so the database's name comes from the first read.
process.env.E2E_DB ??= join(tmpdir(), `gitupcms-e2e-${process.pid}.db`);
export const DB = process.env.E2E_DB;
export const BASE = "http://localhost:4398";
export const SECRET = "local-end-to-end-tests-only-secret";
const GITHUB = "http://127.0.0.1:4397";

export default defineConfig({
  testDir: "e2e/local",
  timeout: 45_000,
  workers: 1,
  // Wide enough that dragTo needs no scrolling: scrolling after the press loses the drag.
  use: { baseURL: BASE, viewport: { width: 1600, height: 1000 }, channel: process.env.E2E_CHROME ? undefined : "chrome", launchOptions: { executablePath: process.env.E2E_CHROME }, screenshot: "only-on-failure" },
  webServer: [
    { command: "node e2e/local/github.mjs", url: GITHUB, env: { PORT: "4397" } },
    { command: "pnpm exec astro dev --ignore-lock --port 4398", url: `${BASE}/sign-in`, timeout: 60_000, env: { DB_PATH: DB, BETTER_AUTH_URL: BASE, BETTER_AUTH_SECRET: SECRET, GITHUB_API_URL: GITHUB, AI_BASE_URL: `${GITHUB}/ai`, PLANS: "" } },
  ],
});
