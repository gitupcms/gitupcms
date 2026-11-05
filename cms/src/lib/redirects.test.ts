import assert from "node:assert/strict";
import test from "node:test";
import { checkRedirects, editRedirects, readRedirects } from "./redirects.ts";

test("redirects round-trip through astro.config", () => {
  const src = `import { defineConfig } from "astro/config";\n\nexport default defineConfig({\n  site: "https://example.com",\n  redirects: {\n    "/old": "/new",\n    "/blog/[slug]": { status: 302, destination: "/articles/[slug]" },\n  },\n});\n`;
  assert.deepEqual(readRedirects(src), { editable: true, redirects: [{ from: "/old", to: "/new", status: 301 }, { from: "/blog/[slug]", to: "/articles/[slug]", status: 302 }] });
  const out = editRedirects(src, [{ from: "/a", to: "/b", status: 308 }]);
  assert.deepEqual(readRedirects(out).redirects, [{ from: "/a", to: "/b", status: 308 }]);
  assert.match(out, /site: "https:\/\/example\.com"/);
  assert.deepEqual(readRedirects(editRedirects(out, [])), { editable: true, redirects: [] });
  assert.equal(readRedirects(`export default defineConfig({ redirects: myRedirects });`).editable, false);
});

test("checkRedirects flattens chains and rejects loops", () => {
  assert.deepEqual(checkRedirects([{ from: "/a", to: "/b", status: 301 }, { from: "/b/", to: "/c", status: 301 }]), [{ from: "/a", to: "/c", status: 301 }, { from: "/b/", to: "/c", status: 301 }]);
  assert.throws(() => checkRedirects([{ from: "/a", to: "/b", status: 301 }, { from: "/b", to: "/a", status: 301 }]), /loop/);
  assert.throws(() => checkRedirects([{ from: "/a", to: "/a/", status: 301 }]), /itself/);
  assert.throws(() => checkRedirects([{ from: "/a", to: "/b", status: 301 }, { from: "/a/", to: "/c", status: 301 }]), /twice/);
  assert.throws(() => checkRedirects([{ from: "/a", to: "/b/[slug]", status: 301 }]), /\[slug\]/);
  assert.throws(() => checkRedirects([{ from: "/a", to: "/b", status: 410 }]), /410/);
});
