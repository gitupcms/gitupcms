import type { E2EConfig } from "e2e";
import { web } from "@e2e-dev/web";

// Deterministic tests only (no model): `pnpm e2e:new`. Runs against production by default; E2E_BASE points it at `pnpm dev`.
// The signed-in flows stay in the Playwright suite (e2e/): GitHub sign-in cannot be scripted, so those tests use a saved session.
export default {
  tests: "tests/**/*.e2e.ts",
  targets: [{ engine: web(), app: { url: process.env.E2E_BASE ?? "https://app.gitupcms.com" } }],
} satisfies E2EConfig;
