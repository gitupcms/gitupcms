import { expect, test } from "@playwright/test";
import { signIn } from "./session";

test("a reload goes on in the open chat; a new chat stays new", async ({ page, context }) => {
  await signIn(context);
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    const chat = (id: string, text: string) => ({ id, title: text, at: Date.now(), messages: [{ role: "user", text, picks: [] }] });
    localStorage.setItem("gitupcms-ai-chats:/api/e2e/site/main", JSON.stringify([chat("one", "Make it blue"), chat("two", "Add a map")]));
  });
  await page.goto("/e2e/site/main/editor");
  await expect(page.getByText("Make it blue")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("button", { name: /^Add a map/ }).click();
  await page.reload();
  await expect(page.getByText("Add a map")).toBeVisible();
  await expect(page.getByText("Make it blue")).toHaveCount(0);
  await page.getByRole("button", { name: "New chat" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "History" })).toBeVisible();
  await expect(page.getByText("Add a map")).toHaveCount(0);
});
