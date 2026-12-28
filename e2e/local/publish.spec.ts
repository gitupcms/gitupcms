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

test("a post's translation follows the blog writing rules; another page's doesn't", async ({ page, context }) => {
  await signIn(context);
  const post = (path: string, content: string) => ({ path, sha: null, content, edits: [] });
  const files = [
    post("src/content/blog/tr/ceviri.md", "---\ntitle: Çeviri\n---\nEski yazı burada.\n"),
    post("src/content/blog/en/ceviri.md", "---\ntitle: Translation\n---\nOld text\n"),
    post("src/content/services/tr/ceviri.md", "---\ntitle: Hizmet\n---\nEski hizmet burada.\n"),
    post("src/content/services/en/ceviri.md", "---\ntitle: Service\n---\nOld text\n"),
  ];
  const api = "/api/e2e/site/main/visual/edit";
  for (const f of files) expect((await page.request.post(api, { data: { action: "publish", files: [f], edits: [], message: "Add", count: 1 } })).status()).toBe(200);
  for (const [kind, from, to] of [["blog", "Eski yazı burada.", "Yeni yazı."], ["services", "Eski hizmet burada.", "Yeni hizmet."]]) {
    const res = await page.request.post(api, { data: { action: "text", page: "/", translate: true, changes: [{ from, to, source: `src/content/${kind}/tr/ceviri.md` }] } });
    const { data } = await res.json();
    expect(data.translateErrors).toEqual([]);
    expect(data.saved).toContain(`src/content/${kind}/en/ceviri.md`);
  }
  const asked: string[][] = await (await page.request.get("http://127.0.0.1:4397/ai/asked")).json();
  const system = (text: string) => asked.find(([, user]) => user?.includes(`After: ${text}`))![0];
  expect(system("Yeni yazı.")).toContain("Blog writing rules");
  // English text: no Turkish humanizer.
  expect(system("Yeni yazı.")).not.toContain("Türkçe humanizer");
  expect(system("Yeni hizmet.")).not.toContain("Blog writing rules");
});
