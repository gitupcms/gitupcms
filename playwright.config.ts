import { defineConfig } from "@playwright/test";

// Runs against production by default; set E2E_BASE to point at a local `pnpm dev`.
export default defineConfig({
  testDir: "e2e",
  // Those have their own server: `pnpm e2e:local`.
  testIgnore: "local/**",
  timeout: 60_000,
  retries: 1,
  use: {
    baseURL: process.env.E2E_BASE ?? "https://app.gitupcms.com",
    storageState: "e2e/.auth.json",
    // Uses the installed Chrome; set E2E_CHROME to a binary path to override.
    channel: process.env.E2E_CHROME ? undefined : "chrome",
    launchOptions: { executablePath: process.env.E2E_CHROME },
  },
});
