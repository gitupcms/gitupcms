import assert from "node:assert/strict";
import test from "node:test";
import { checkRedirects, editRedirects, pageRoutes, readRedirects, RedirectError } from "./redirects.ts";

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

test("checkRedirects errors carry a key and values for translation", () => {
  assert.throws(() => checkRedirects([{ from: "/a", to: "/a", status: 301 }]), (e: unknown) => e instanceof RedirectError && e.key === "redirects.err.self" && e.vars.from === "/a" && /itself/.test(e.message));
});

test("a dynamic redirect needs a real page as its destination", () => {
  const routes = pageRoutes(["src/pages/index.astro", "src/pages/blog/[slug].astro", "src/pages/about/index.md", "src/pages/_draft.astro", "README.md"]);
  assert.deepEqual(routes, ["/", "/blog/[slug]", "/about"]);
  const r = (to: string) => [{ from: "/old/[slug]", to, status: 301 }];
  assert.equal(checkRedirects(r("/blog/[slug]"), routes)[0].to, "/blog/[slug]");
  assert.throws(() => checkRedirects(r("/nope/[slug]"), routes), (e: unknown) => e instanceof RedirectError && e.key === "redirects.err.route");
  assert.doesNotThrow(() => checkRedirects(r("/nope/[slug]")));
});

const err = (list: Parameters<typeof checkRedirects>[0], routes?: string[]) => {
  try {
    checkRedirects(list, routes);
  } catch (e) {
    assert.ok(e instanceof RedirectError);
    return { key: e.key, vars: e.vars, message: e.message };
  }
  assert.fail("checkRedirects did not throw");
};

test("every validation error names its rule in the message and in its values", () => {
  assert.deepEqual(err([{ from: "old", to: "/b", status: 301 }]), { key: "redirects.err.source", vars: { from: "old" }, message: '"old": the source must be a path starting with /.' });
  assert.deepEqual(err([{ from: "/a", to: "b", status: 301 }]), { key: "redirects.err.destination", vars: { to: "b" }, message: '"b": the destination must be a path starting with / or an https:// URL.' });
  assert.deepEqual(err([{ from: "/a", to: "/b", status: 200 }]), { key: "redirects.err.status", vars: { status: 200, list: "301, 302, 303, 307, 308" }, message: "200 is not a redirect status Astro supports (301, 302, 303, 307, 308)." });
  assert.deepEqual(err([{ from: "/a", to: "/b", status: 301 }, { from: "/a", to: "/c", status: 301 }]).vars, { from: "/a" });
  assert.deepEqual(err([{ from: "/a", to: "/b/[x]/[y]", status: 301 }]), { key: "redirects.err.params", vars: { to: "/b/[x]/[y]", missing: "x], [y", from: "/a" }, message: '"/b/[x]/[y]" uses [x], [y], which "/a" does not have.' });
  assert.deepEqual(err([{ from: "/a", to: "/b", status: 301 }, { from: "/b", to: "/a", status: 301 }]), { key: "redirects.err.loop", vars: { from: "/a" }, message: '"/a" redirects in a loop.' });
  assert.deepEqual(err([{ from: "/old/[slug]", to: "/nope/[slug]", status: 301 }], ["/blog/[slug]"]).vars, { to: "/nope/[slug]" });
});

test("checkRedirects checks whole paths, trims them and defaults a missing status to 301", () => {
  assert.equal(err([{ from: "/a b", to: "/b", status: 301 }]).key, "redirects.err.source");
  assert.equal(err([{ from: "/a", to: "/b c", status: 301 }]).key, "redirects.err.destination");
  assert.equal(err([{ from: '/a"', to: "/b", status: 301 }]).key, "redirects.err.source");
  assert.deepEqual(checkRedirects([{ from: " /a ", to: " http://x.com/b ", status: 0 }]), [{ from: "/a", to: "http://x.com/b", status: 301 }]);
  assert.deepEqual(checkRedirects([{ from: "/a", to: "/b", status: "302" as unknown as number }]), [{ from: "/a", to: "/b", status: 302 }]);
});

test("route and parameter checks", () => {
  const routes = ["/blog/[slug]", "/docs/[...path]"];
  // A trailing slash on the destination still names the page; an external destination is not a page of the site.
  assert.equal(checkRedirects([{ from: "/old/[slug]", to: "/blog/[slug]/", status: 301 }], routes)[0].to, "/blog/[slug]/");
  assert.equal(checkRedirects([{ from: "/old/[slug]", to: "https://x.com/[slug]", status: 301 }], routes)[0].to, "https://x.com/[slug]");
  // A redirect without parameters is not checked against the routes.
  assert.equal(checkRedirects([{ from: "/a", to: "/nope", status: 301 }], routes)[0].to, "/nope");
  assert.equal(checkRedirects([{ from: "/d/[...path]", to: "/docs/[...path]", status: 301 }], routes)[0].to, "/docs/[...path]");
  assert.equal(err([{ from: "/d/[...rest]", to: "/docs/[...path]", status: 301 }]).vars.missing, "path");
});

test("pageRoutes keeps only page files under src/pages", () => {
  assert.deepEqual(pageRoutes(["src/pages/a.html.ts", "x/src/pages/b.astro", "src/pages/c.astro.bak", "src/pages/blog/_parts/x.astro", "src/pages/indexes.md", "src/pages/blog/index.mdx"]), ["/a.html", "/indexes", "/blog"]);
});

test("readRedirects: what it can and cannot edit", () => {
  assert.deepEqual(readRedirects(`const x = 1;`), { redirects: [], editable: false });
  assert.deepEqual(readRedirects(`export default defineConfig({ site: "https://x.com" });`), { redirects: [], editable: true });
  assert.deepEqual(readRedirects(`export default { redirects: { "/a": "/b" } };`), { redirects: [{ from: "/a", to: "/b", status: 301 }], editable: true });
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: { "/a": target, "/b": { status: 302, destination: "/c" } } });`), { redirects: [], editable: false });
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: { "/a": base + "/b" } });`), { redirects: [], editable: false });
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: { "/a": { status: 302 } } });`), { redirects: [], editable: false });
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: { "/a": { destination: "/b" } } });`), { redirects: [{ from: "/a", to: "/b", status: 301 }], editable: true });
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: { "/a": { destination: "/b", status: 307 } } });`), { redirects: [{ from: "/a", to: "/b", status: 307 }], editable: true });
});

test("editRedirects writes plain 301s, objects for the rest, one per line, and removes an empty list", () => {
  const src = `import { defineConfig } from "astro/config";\n\nexport default defineConfig({\n  site: "https://x.com",\n});\n`;
  const out = editRedirects(src, [{ from: "/a", to: "/b", status: 301 }, { from: "/c", to: "/d", status: 302 }]);
  assert.equal(out, `import { defineConfig } from "astro/config";\n\nexport default defineConfig({\n  site: "https://x.com",\n  redirects: {\n    "/a": "/b",\n    "/c": { status: 302, destination: "/d" },\n  },\n});\n`);
  assert.equal(editRedirects(out, []), src);
  assert.throws(() => editRedirects(`module.exports = {}`, []), /Could not find defineConfig\(\{ \.\.\. \}\) in astro\.config\./);
});

test("only a trailing slash is ignored when comparing paths, and a chain into a loop is caught", () => {
  assert.deepEqual(checkRedirects([{ from: "/a/b", to: "/x", status: 301 }, { from: "/ab", to: "/y", status: 301 }]).length, 2);
  assert.equal(checkRedirects([{ from: "/a/b", to: "/ab", status: 301 }])[0].to, "/ab");
  assert.deepEqual(err([{ from: "/x", to: "/a", status: 301 }, { from: "/a", to: "/b", status: 301 }, { from: "/b", to: "/a", status: 301 }]).vars, { from: "/x" });
});

test("readRedirects: only whole string literals, and a non-object value gives nothing", () => {
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: { "/a": "/b" + suffix } });`), { redirects: [], editable: false });
  assert.deepEqual(readRedirects(`export default defineConfig({ redirects: myRedirects });`), { redirects: [], editable: false });
  assert.deepEqual(pageRoutes(["src/pages/my_page.astro"]), ["/my_page"]);
});
