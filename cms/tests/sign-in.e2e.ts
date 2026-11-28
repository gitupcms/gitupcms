// Signed-out smoke test: no GitHub session needed. Ported from nothing: new, the Playwright suite has no signed-out test.
import { test } from "@e2e-dev/web";
import { expect } from "e2e";

const languages = ["English", "Deutsch", "Français", "Español", "Português", "Italiano", "Türkçe"];

test("a signed-out visitor is sent to the sign-in page", async ({ app, browser }) => {
  await app.open("/");
  await expect(browser).toHaveURL(/\/sign-in/);
});

test("the sign-in page offers all seven languages", async ({ app, screen }) => {
  await app.open("/sign-in");
  await screen.getByRole("button", { name: "Language" }).click();
  for (const name of languages) await expect(screen.getByText(name, { exact: true })).toBeVisible();
});
