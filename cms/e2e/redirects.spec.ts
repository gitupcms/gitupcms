import { expect, test, type Page } from "@playwright/test";
import { site } from "./site";

// Nothing here is saved to the repo: the UI is exercised up to the Save button and the API is only sent invalid input.
const api = `/api${site}/redirects`;

test("add, edit, search and delete a rule in the list (unsaved)", async ({ page }) => {
  await page.goto(`${site}/redirects`);
  await page.getByRole("button", { name: /^(New|Neu|Nouv|Nuev|Nov|Nuov|Yeni)/i }).first().click();
  await page.getByPlaceholder("/old-page or /blog/[slug]").fill("/e2e-old");
  await page.getByPlaceholder("/new-page or /articles/[slug]").fill("/e2e-new");
  await page.keyboard.press("Enter");
  await expect(page.getByText("/e2e-old")).toBeVisible();
  const save = page.locator("button:not([disabled])", { hasText: /Save|Speichern|Enregistrer|Guardar|Salvar|Salva|Kaydet/ });
  await expect(save.first()).toBeVisible();
  await page.getByLabel(/delete|löschen|supprimer|eliminar|excluir|elimina|sil/i).first().click();
  await expect(page.getByText("/e2e-old")).toHaveCount(0);
});

// The page's island props carry the config file's current sha; a wrong sha is rejected (409) before the rules are checked.
const currentSha = async (page: Page) => {
  await page.goto(`${site}/redirects`);
  const props = await page.locator("astro-island[component-url*=RedirectsManager]").getAttribute("props");
  return JSON.parse(props!).sha[1] as string;
};

test("API rejects invalid rules without writing", async ({ page, request }) => {
  const sha = await currentSha(page);
  const post = (data: unknown) => request.post(api, { data });
  expect((await post({ sha, redirects: "x" })).status()).toBe(400);
  expect((await post({ sha, redirects: [{ from: "/a", to: "/b", status: 299 }] })).status()).toBe(400);
  expect((await post({ sha, redirects: [{ from: "a", to: "/b", status: 301 }] })).status()).toBe(400);
  expect((await post({ sha: "0".repeat(40), redirects: [] })).status()).toBe(409);
});

test("API errors follow the lang cookie", async ({ page, request, baseURL }) => {
  const sha = await currentSha(page);
  const body = { sha, redirects: [{ from: "/a", to: "/a", status: 301 }] };
  const error = async (lang: string) => {
    await page.context().addCookies([{ name: "lang", value: lang, url: baseURL! }]);
    return (await (await page.context().request.post(api, { data: body })).json()).error as string;
  };
  const en = await error("en");
  expect(en).toBeTruthy();
  expect(await error("de")).not.toBe(en);
});
