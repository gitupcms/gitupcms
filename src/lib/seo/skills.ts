/** The SEO agents' know-how: each agent is a folder `skills/<id>/` with a SKILL.md the AI follows. */
export const SKILL_IDS = ["seo", "geo", "images", "keywords", "links", "indexing", "pagespeed"] as const;
export type SkillId = (typeof SKILL_IDS)[number];
export type Skill = { id: SkillId; description: string; body: string };

export const skillPath = (id: SkillId) => `skills/${id}/SKILL.md`;
/** Ends a prompt written by a button; the server then gives the AI that skill. */
export const followSkill = (id: SkillId) => `Follow ${skillPath(id)}.`;

export const parseSkill = (id: SkillId, raw: string): Skill => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  return { id, description: /^description:\s*(.+)$/m.exec(m?.[1] ?? "")?.[1].trim() ?? "", body: (m?.[2] ?? raw).trim() };
};

/** The skills a text names by their path. */
export const namedSkills = (text: string) => SKILL_IDS.filter((id) => text.includes(skillPath(id)));
