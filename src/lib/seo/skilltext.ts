/** Server only: skills as the AI reads them, with their references. */
import { readBlobs } from "@/lib/github";
import type { Site } from "@/lib/site";
import { OWN_SKILLS, parseSkill, postSkills, skillPath, type OwnSkill, type SkillId } from "./skills";
import { SKILLS } from "./skillfiles";

const raw = import.meta.glob<string>("/skills/*/references/*.md", { query: "?raw", import: "default", eager: true });
const REFERENCES = Object.fromEntries(Object.entries(raw).map(([path, text]) => [path.slice(1), text]));

const referencesOf = (id: SkillId) => Object.keys(REFERENCES).filter((p) => p.startsWith(`skills/${id}/`));
export const isReference = (path: string) => path in REFERENCES;
export const referenceText = (path: string) => `--- ${path}\n${REFERENCES[path]}`;

/** The skills this site has its own version of. */
export type SiteSkills = Partial<Record<SkillId, string>>;
export const siteSkills = async (site: Site): Promise<SiteSkills> => {
  const entries = site.tree.entries.filter((e) => e.type === "blob" && OWN_SKILLS.some((id) => skillPath(id) === e.path));
  const texts = entries.length ? await readBlobs(site.octokit, site.owner, site.repo, entries) : new Map<string, string | null>();
  return Object.fromEntries(OWN_SKILLS.flatMap((id) => (texts.get(skillPath(id))?.trim() ? [[id, parseSkill(id, texts.get(skillPath(id))!).body.slice(0, 50_000)]] : [])));
};

const ownTr = import.meta.glob<string>("/skills/*/SKILL.tr.md", { query: "?raw", import: "default", eager: true });
/** Gitupcms's own text, as the owner starts from it: in Turkish where there is one and the admin is in Turkish. */
export const defaultSkill = (id: OwnSkill, lang: string) => (lang === "tr" && ownTr[`/skills/${id}/SKILL.tr.md`]?.trim()) || SKILLS[id].body;

export const skillText = (ids: readonly SkillId[], own: SiteSkills = {}) =>
  ids.map((id) => `--- ${skillPath(id)}\n${own[id] ?? SKILLS[id].body}${referencesOf(id).length ? `\n\nReferences (ask by path when needed): ${referencesOf(id).join(", ")}` : ""}`).join("\n\n");
/** Skills with every reference: for an AI that can't ask for files. */
export const fullSkillText = (ids: readonly SkillId[]) => [skillText(ids), ...ids.flatMap(referencesOf).map(referenceText)].join("\n\n");
/** The rules for a blog post in one language, for an AI that writes it in one go: the skills without their references. */
export const postRules = (own: SiteSkills = {}) => (lang: string) => postSkills(lang).map((id) => `--- ${skillPath(id)}\n${own[id] ?? SKILLS[id].body}`).join("\n\n");
