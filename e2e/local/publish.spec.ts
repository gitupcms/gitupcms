import { expect, test } from "@playwright/test";
import { signIn } from "./session";

test("a published post's links go to the site's real addresses", async ({ page, context }) => {
  await signIn(context);
  const path = "src/content/blog/tr/leke.md";
  const content = "---\ntitle: Leke\n---\n[Yazın](/contact/) ya da [bak](/services/yok/).\n";
  const res = await page.request.post("/api/e2e/site/main/visual/edit", { data: { action: "publish", files: [{ path, sha: null, content, edits: [] }], edits: [], message: "Leke", count: 1 } });
  expect(res.status()).toBe(200);
  const { data } = await res.json();
  expect(data.saved).toEqual([path]);
  expect(data.contents[path]).toContain("[Yazın](/iletisim/)");
  // Committed too, not only answered.
  const saved = await page.request.get(`/api/e2e/site/main/visual/source`);
  expect((await saved.json()).data.files[path]).toBe(data.contents[path]);
});
