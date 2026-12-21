import { test } from "node:test";
import assert from "node:assert/strict";
import { dropBridge, needsRebrand, rebrandable, rebrandSite } from "./rebrand.ts";
import { blobHash } from "./templateupdate.ts";

const layout = `---\nimport PageSeo from "@/components/wuppy/PageSeo.astro";\nimport WuppycmsBridge from "@/components/WuppycmsBridge.astro";\nimport GitupcmsEdit from "@/components/GitupcmsEdit.astro";\n---\n<body>\n    <WuppycmsBridge />\n    <GitupcmsEdit />\n</body>\n`;
const seo = `<meta name="wuppy-seo" content="start" />`;
const site = () =>
  new Map([
    ["src/layouts/Layout.astro", layout],
    ["src/components/WuppycmsBridge.astro", "<script>wuppycms:hello</script>"],
    ["src/components/wuppy/PageSeo.astro", seo],
    ["astro.config.mjs", `import wuppySeo from "./src/components/wuppy/seo.mjs";\nwuppySeo()`],
    ["src/pages/index.astro", "<h1>Hi</h1>"],
  ]);

test("old names become Gitupcms and the bridge goes", () => {
  const { write, remove } = rebrandSite(site());
  assert.deepEqual(remove.sort(), ["src/components/WuppycmsBridge.astro", "src/components/wuppy/PageSeo.astro"]);
  assert.equal(write.get("src/components/gitupcms/PageSeo.astro"), `<meta name="gitupcms-seo" content="start" />`);
  assert.equal(write.get("astro.config.mjs"), `import gitupcmsSeo from "./src/components/gitupcms/seo.mjs";\ngitupcmsSeo()`);
  assert.ok(!write.has("src/pages/index.astro"));
  for (const text of write.values()) assert.doesNotMatch(text, /wuppy|Bridge/i);
  assert.match(write.get("src/layouts/Layout.astro")!, /<body>\n    <GitupcmsEdit \/>\n<\/body>/);
});

test("the template manifest follows: untouched files stay untouched, edited ones stay edited", () => {
  const files = { "src/layouts/Layout.astro": "edited-before", "src/components/WuppycmsBridge.astro": "x", "src/components/wuppy/PageSeo.astro": blobHash(seo) };
  const { manifest, write } = rebrandSite(site(), { template: "t", version: "1", files });
  assert.deepEqual(manifest!.files, {
    "src/layouts/Layout.astro": "edited-before",
    "src/components/gitupcms/PageSeo.astro": blobHash(write.get("src/components/gitupcms/PageSeo.astro")!),
  });
});

test("a site with both folders keeps them, a foreign Bridge component is left alone", () => {
  const both = site().set("src/components/gitupcms/PageSeo.astro", "new");
  assert.deepEqual(rebrandSite(both).remove, ["src/components/WuppycmsBridge.astro"]);
  const own = new Map([["src/components/GitupcmsBridge.astro", "<p>mine</p>"], ["src/layouts/L.astro", `import B from "../components/GitupcmsBridge.astro"\n<B />\n`]]);
  assert.equal(rebrandSite(own).write.size + rebrandSite(own).remove.length, 0);
});

test("only source is read, and only when there is something to clean", () => {
  assert.equal(needsRebrand(["src/components/GitupcmsEdit.astro"]), false);
  assert.equal(needsRebrand(["src/components/GitupcmsBridge.astro"]), true);
  assert.equal(needsRebrand(["src/components/wuppy/seo.mjs"]), true);
  assert.ok(rebrandable("src/lib/i18n.ts") && rebrandable("astro.config.mjs"));
  assert.ok(!rebrandable("src/content/posts/a.ts") && !rebrandable("package.json") && !rebrandable("src/a.md"));
  assert.equal(dropBridge("no bridge"), "no bridge");
});
