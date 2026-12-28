import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { DB } from "../../playwright.local.config";
import { signIn } from "./session";

test("a site never checked is checked on opening; if that fails, only the sections that need it ask", async ({ page, context }) => {
  await signIn(context);
  const db = new Database(DB);
  db.prepare("INSERT OR IGNORE INTO site_plugin (owner, repo, plugin) VALUES ('e2e', 'site', 'seo')").run();
  db.close();
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let runs = 0;
  await page.route("**/api/e2e/site/main/seo", async (route) => {
    if (route.request().postDataJSON().action !== "run") return route.continue();
    runs++;
    await held;
    await route.fulfill({ status: 502, json: { error: "No page could be read." } });
  });
  await page.goto("/e2e/site/main/seo");
  await expect(page.getByRole("status")).toContainText("Checking");
  await expect(page.getByRole("button", { name: "Check the site" })).toHaveCount(0);
  answer();
  await expect(page.getByRole("alert").filter({ hasText: "No page could be read." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check the site" })).toHaveCount(2);
  expect(runs).toBe(1);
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
