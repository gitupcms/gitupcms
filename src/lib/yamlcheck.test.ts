import assert from "node:assert/strict";
import { test } from "node:test";
import { yamlOk } from "./yamlcheck.ts";

test("yamlOk: broken YAML is refused only when it is new", () => {
  // Markdown frontmatter.
  assert.equal(yamlOk("src/content/a.md", "---\ntitle: ok\n---\n\nBody", "---\ntitle: 'x\n---\n\nBody"), false);
  assert.equal(yamlOk("src/content/a.md", "---\ntitle: 'x\n---\n\nBody", "---\ntitle: 'y\n---\n\nBody"), true);
  assert.equal(yamlOk("src/content/a.md", "---\ntitle: 'x\n---\n\nBody", "---\ntitle: ok\n---\n\nBody"), true);
  // A new file is refused when its YAML is broken.
  assert.equal(yamlOk("src/content/a.mdx", null, "---\ntitle: 'x\n---\n"), false);
  assert.equal(yamlOk("src/content/a.mdx", null, "---\ntitle: ok\n---\n"), true);
  // Whole YAML files.
  assert.equal(yamlOk("src/data/a.yml", "a: 1", "a: [1"), false);
  assert.equal(yamlOk("src/data/a.yaml", "a: [1", "a: [2"), true);
  assert.equal(yamlOk("src/data/a.yaml", null, "a: [2"), false);
  // Other files and files without frontmatter are not YAML.
  assert.equal(yamlOk("src/pages/a.astro", "---\nconst x = 'y';\n---\n", "---\nconst x = 'y\n---\n"), true);
  assert.equal(yamlOk("src/content/a.md", "no frontmatter", "still none"), true);
});
