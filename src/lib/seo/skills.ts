/** The AI's know-how: each is a folder `skills/<id>/` with a SKILL.md it follows, and `references/` it may ask for. The SEO agents are these. */
export const SEO_SKILLS = ["seo", "geo", "images", "keywords", "links", "indexing"] as const;
/** Skills whose issues come from the PageSpeed scan. */
export const SPEED_SKILLS = ["pagespeed", "performance", "core-web-vitals", "accessibility", "best-practices", "web-quality-audit"] as const;
export const SKILL_IDS = [...SEO_SKILLS, ...SPEED_SKILLS, "new-post", "blog", "turkce-humanizer"] as const;
export type SkillId = (typeof SKILL_IDS)[number];
export type SpeedSkill = (typeof SPEED_SKILLS)[number];
/** Skills a site can have its own version of: a file at the same path in its repo, edited in Gitupcms Marketing. */
export const OWN_SKILLS = ["blog", "turkce-humanizer"] as const satisfies readonly SkillId[];
export type OwnSkill = (typeof OWN_SKILLS)[number];
export const isOwnSkill = (id: unknown): id is OwnSkill => (OWN_SKILLS as readonly unknown[]).includes(id);
export type Skill = { id: SkillId; description: string; body: string };

export const isSpeedSkill = (id: string): id is SpeedSkill => (SPEED_SKILLS as readonly string[]).includes(id);
export const skillPath = (id: SkillId) => `skills/${id}/SKILL.md`;
/** Ends a prompt written by a button; the server then gives the AI those skills. */
export const followSkill = (...ids: SkillId[]) => `Follow ${ids.map(skillPath).join(" and ")}.`;

export const parseSkill = (id: SkillId, raw: string): Skill => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  return { id, description: /^description:\s*(.+)$/m.exec(m?.[1] ?? "")?.[1].trim() ?? "", body: (m?.[2] ?? raw).trim() };
};

/** The site's version of a skill, from the text its owner wrote. */
export const skillFile = ({ id, description }: Pick<Skill, "id" | "description">, body: string) => `---\nname: ${id}\ndescription: ${description}\n---\n\n${body.trim()}\n`;

const POST = /\bblog|\bmakale|\barticle|\bartikel|\bbeitr[aä]g|\bart[ií]cul|\bartigo|\barticol|\bnew post\b/i;
const POST_FILE = /^src\/content\/(blog|posts?|news|articles?|yazilar|makaleler)\/.+\.mdx?$/;
export const isPostFile = (path: string) => POST_FILE.test(path);
/** What a text for a blog post in this language follows. */
export const postSkills = (lang: string): SkillId[] => ["blog", ...(/^tr\b/i.test(lang) ? (["turkce-humanizer"] as const) : [])];
/** What a request about a blog post follows, unasked: the site's blog rules, and the humanizer where the text is Turkish. */
export const writingSkills = (request: string, files: string[], turkish: boolean): SkillId[] =>
  POST.test(request) || files.some(isPostFile) ? postSkills(turkish || /[ğışİĞŞ]/.test(request) ? "tr" : "") : [];

/** The skills a text names by their path. */
export const namedSkills = (text: string) => SKILL_IDS.filter((id) => text.includes(skillPath(id)));
