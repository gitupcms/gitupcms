/** The AI's know-how: each is a folder `skills/<id>/` with a SKILL.md it follows, and `references/` it may ask for. The SEO agents are these. */
export const SEO_SKILLS = ["seo", "geo", "images", "keywords", "links", "indexing"] as const;
/** Skills whose issues come from the PageSpeed scan. */
export const SPEED_SKILLS = ["pagespeed", "performance", "core-web-vitals", "accessibility", "best-practices", "web-quality-audit"] as const;
export const SKILL_IDS = [...SEO_SKILLS, ...SPEED_SKILLS, "new-post"] as const;
export type SkillId = (typeof SKILL_IDS)[number];
export type SpeedSkill = (typeof SPEED_SKILLS)[number];
export type Skill = { id: SkillId; description: string; body: string };

export const isSpeedSkill = (id: string): id is SpeedSkill => (SPEED_SKILLS as readonly string[]).includes(id);
export const skillPath = (id: SkillId) => `skills/${id}/SKILL.md`;
/** Ends a prompt written by a button; the server then gives the AI those skills. */
export const followSkill = (...ids: SkillId[]) => `Follow ${ids.map(skillPath).join(" and ")}.`;

export const parseSkill = (id: SkillId, raw: string): Skill => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  return { id, description: /^description:\s*(.+)$/m.exec(m?.[1] ?? "")?.[1].trim() ?? "", body: (m?.[2] ?? raw).trim() };
};

/** The skills a text names by their path. */
export const namedSkills = (text: string) => SKILL_IDS.filter((id) => text.includes(skillPath(id)));
