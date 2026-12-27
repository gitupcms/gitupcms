import { expect, test } from "@playwright/test";
import { langs, site } from "./site";

// Raw dictionary keys look like "redirects.tab" or "site.err.admin": a missing translation shows up as one.
const rawKey = /\b(?:tasks|redirects|site|editor|visual|review|actions|collection|members|nav|common|rewrite)\.[a-zA-Z]+(?:\.[a-zA-Z]+)*\b(?!\()/;

for (const lang of langs) {
  for (const path of ["/tasks", "/redirects", "/plugins", "/seo", "/menus", "/reviews", "/actions", "/editor", "/rewrite"]) {
    test(`${path} in ${lang}: opens, no raw keys, no page errors`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "lang", value: lang, url: baseURL! }]);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const res = await page.goto(site + path);
      expect(res?.status()).toBe(200);
      await page.waitForLoadState("networkidle");
      const text = await page.locator("main, body").first().innerText();
      expect(text.match(rawKey)?.[0]).toBeUndefined();
      expect(errors).toEqual([]);
    });
  }
}
