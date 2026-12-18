// One-time: `pnpm e2e:login`, sign in with GitHub in the window that opens, then close it. Saves e2e/.auth.json (gitignored).
import { chromium } from "@playwright/test";

const base = process.env.E2E_BASE ?? "https://app.gitupcms.com";
const browser = await chromium.launch({ headless: false, channel: process.env.E2E_CHROME ? undefined : "chrome", executablePath: process.env.E2E_CHROME });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(base);
console.log("Sign in, then press Enter here.");
await new Promise((r) => process.stdin.once("data", r));
await context.storageState({ path: "e2e/.auth.json" });
await browser.close();
