import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DESCRIPTION, TITLE } from "./checks.ts";
import { followSkill, namedSkills, parseSkill, SKILL_IDS, skillFile, skillPath, writingSkills } from "./skills.ts";

const root = new URL("../../../", import.meta.url);

test("every agent has a skill folder with a named, described SKILL.md, and no folder is unused", () => {
  assert.deepEqual(readdirSync(new URL("skills/", root)).sort(), [...SKILL_IDS].sort());
  for (const id of SKILL_IDS) {
    const raw = readFileSync(new URL(skillPath(id), root), "utf8");
    assert.match(raw, new RegExp(`^---\\nname: ${id}\\n`));
    const s = parseSkill(id, raw);
    assert.ok(s.description.length > 40, id);
    assert.match(s.body, /^# /, id);
  }
});

test("the seo skill's lengths are the ones the check uses", () => {
  const { body } = parseSkill("seo", readFileSync(new URL(skillPath("seo"), root), "utf8"));
  assert.ok(body.includes(`${TITLE.min}-${TITLE.max} characters`) && body.includes(`${DESCRIPTION.min}-${DESCRIPTION.max}`));
});

test("a prompt names its skill by path only", () => {
  assert.deepEqual(namedSkills(`Fix contrast. ${followSkill("pagespeed")}`), ["pagespeed"]);
  assert.deepEqual(namedSkills("make pagespeed and seo better"), []);
});

test("a blog post gets the blog rules, a Turkish one the humanizer too", () => {
  assert.deepEqual(writingSkills("Write a blog post about roofs", [], false), ["blog"]);
  assert.deepEqual(writingSkills("Halı yıkama için blog yazısı ekle", [], false), ["blog", "turkce-humanizer"]);
  assert.deepEqual(writingSkills("make the intro shorter", ["src/content/posts/tr/hali.md"], true), ["blog", "turkce-humanizer"]);
  assert.deepEqual(writingSkills("make the button blue", ["src/pages/index.astro"], true), []);
});

test("the owner's text comes back from its file as it was written", () => {
  const raw = skillFile({ id: "blog", description: "The rules." }, "# Rules\n\n---\n\n- Short.\n");
  assert.deepEqual(parseSkill("blog", raw), { id: "blog", description: "The rules.", body: "# Rules\n\n---\n\n- Short." });
});
