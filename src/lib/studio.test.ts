import assert from "node:assert/strict";
import { test } from "node:test";
import { adminScreen, adminScreens, type ScreenSite } from "./studio.ts";

const t = (key: string) => key;
const site = (over: Partial<ScreenSite> = {}): ScreenSite => ({
  owner: "octo",
  repo: "blog",
  branch: "main",
  canEdit: true,
  canAdmin: true,
  isAstro: true,
  schema: {
    collections: [
      { name: "posts", label: "Posts" },
      { name: "menus", label: "Menus" },
      { name: "menuLocations", label: "Menu locations", data: {} },
      { name: "authors", label: "Authors", data: {} },
    ],
    media: [{ name: "images", label: "Images" }],
  },
  config: { publishing: { mode: "direct" }, libraries: [{ key: "r2", name: "R2", source: { integration: "x" } }, { key: "repo", name: "Repo", source: "repo" }] },
  tree: { entries: [{ path: "src/pages/about.astro", type: "blob" }] },
  sha: (p) => (p === "astro.config.mjs" ? "abc" : undefined),
  hasMenus: true,
  plugins: new Set(["comments"]),
  workspace: "w1",
  ...over,
});

test("an admin sees every screen the site has, in sidebar order", () => {
  assert.deepEqual(
    adminScreens(site(), t).map((s) => s.path),
    [
      "/octo/blog/main/tasks",
      "/octo/blog/main/pages",
      "/octo/blog/main/collection/posts",
      "/octo/blog/main/collection/authors",
      "/octo/blog/main/menus",
      "/octo/blog/main/redirects",
      "/octo/blog/main/comments",
      "/octo/blog/main/plugins",
      "/octo/blog/main/media/images",
      "/octo/blog/main/media/r2",
      "/octo/blog/main/actions",
      "?configure=site",
      "?settings=general&workspace=w1",
    ],
  );
});

test("a viewer of a plain site gets only what they can open", () => {
  const paths = adminScreens(site({ canEdit: false, canAdmin: false, isAstro: false, hasMenus: false, workspace: null, tree: { entries: [] }, config: { publishing: { mode: "review" }, libraries: [] } }), t).map((s) => s.path);
  assert.deepEqual(paths, ["/octo/blog/main/tasks", "/octo/blog/main/collection/posts", "/octo/blog/main/collection/menus", "/octo/blog/main/collection/menuLocations", "/octo/blog/main/collection/authors", "/octo/blog/main/reviews", "/octo/blog/main/media/images"]);
});

test("only a listed screen is accepted", () => {
  const screens = adminScreens(site({ branch: "feat/x" }), t);
  assert.equal(adminScreen(screens, " /octo/blog/feat%2Fx/plugins/ "), "/octo/blog/feat%2Fx/plugins");
  assert.equal(adminScreen(screens, "?configure=site"), "?configure=site");
  assert.equal(adminScreen(screens, "/other/site/main/plugins"), null);
  assert.equal(adminScreen(screens, "https://evil.example"), null);
  assert.equal(adminScreen(screens, 42), null);
});
