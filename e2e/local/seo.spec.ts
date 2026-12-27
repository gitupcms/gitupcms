import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { DB } from "../../playwright.local.config";
import { signIn } from "./session";

test("before the first check, only the sections that need it ask for it", async ({ page, context }) => {
  await signIn(context);
  const db = new Database(DB);
  db.prepare("INSERT OR IGNORE INTO site_plugin (owner, repo, plugin) VALUES ('e2e', 'site', 'seo')").run();
  db.close();
  await page.goto("/e2e/site/main/seo");
  const open = (name: string) => page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name }).click();
  await expect(page.getByText("reads every page of the site")).toBeVisible();
  await open("Issues");
  await expect(page.getByText("page by page and most important first")).toBeVisible();
  await open("Pages Titles");
  await expect(page.getByText("focus keyword are listed here")).toBeVisible();
  await open("Approvals");
  await expect(page.getByText("Nothing waiting.")).toBeVisible();
  await open("Crawlers");
  await expect(page.getByText("public/robots.txt")).toBeVisible();
  // llms.txt can be written and saved without a check.
  await open("llms.txt");
  await page.getByRole("textbox", { name: "public/llms.txt" }).fill("# Site");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Committed");
});
