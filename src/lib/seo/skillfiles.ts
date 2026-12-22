import { parseSkill, SKILL_IDS, skillPath, type Skill, type SkillId } from "./skills";

// In the build, so a deploy needs no extra files.
const raw = import.meta.glob<string>("/skills/*/SKILL.md", { query: "?raw", import: "default", eager: true });

export const SKILLS = Object.fromEntries(SKILL_IDS.map((id) => [id, parseSkill(id, raw[`/${skillPath(id)}`])])) as Record<SkillId, Skill>;
