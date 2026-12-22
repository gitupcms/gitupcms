/** Server only: skills as the AI reads them, with their references. */
import { skillPath, type SkillId } from "./skills";
import { SKILLS } from "./skillfiles";

const raw = import.meta.glob<string>("/skills/*/references/*.md", { query: "?raw", import: "default", eager: true });
const REFERENCES = Object.fromEntries(Object.entries(raw).map(([path, text]) => [path.slice(1), text]));

const referencesOf = (id: SkillId) => Object.keys(REFERENCES).filter((p) => p.startsWith(`skills/${id}/`));
export const isReference = (path: string) => path in REFERENCES;
export const referenceText = (path: string) => `--- ${path}\n${REFERENCES[path]}`;

export const skillText = (ids: readonly SkillId[]) =>
  ids.map((id) => `--- ${skillPath(id)}\n${SKILLS[id].body}${referencesOf(id).length ? `\n\nReferences (ask by path when needed): ${referencesOf(id).join(", ")}` : ""}`).join("\n\n");
/** Skills with every reference: for an AI that can't ask for files. */
export const fullSkillText = (ids: readonly SkillId[]) => [skillText(ids), ...ids.flatMap(referencesOf).map(referenceText)].join("\n\n");
