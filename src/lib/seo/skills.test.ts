import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DESCRIPTION, TITLE } from "./checks.ts";
import { followSkill, namedSkills, parseSkill, SKILL_IDS, skillPath } from "./skills.ts";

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
