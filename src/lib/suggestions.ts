// Every suggestion list for a typed-in business in one AI reply: { fields, names, services, descriptions }.
export type AllSuggestions = { fields: string[]; names: string[]; services: string[]; descriptions: string[] };

const SIZES: Record<keyof AllSuggestions, number> = { fields: 4, names: 5, services: 12, descriptions: 3 };

/** The AI's JSON object (fenced or not); a list it got wrong or left out is empty, a reply that is no object is all empty. */
export function parseAllSuggestions(reply: string): AllSuggestions {
  let out: unknown;
  try {
    out = JSON.parse(reply.trim().replace(/^```\w*\n?|```$/g, "").trim());
  } catch {
    out = null;
  }
  const obj = out && typeof out === "object" && !Array.isArray(out) ? (out as Record<string, unknown>) : {};
  const list = (v: unknown, n: number) =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 300)).filter(Boolean))].slice(0, n) : [];
  return Object.fromEntries(Object.entries(SIZES).map(([k, n]) => [k, list(obj[k], n)])) as AllSuggestions;
}

/**
 * Sub-services per service from an AI reply: `{"subServices": {"Screen repair": ["…"]}}` (or that object alone).
 * Each list trimmed, deduplicated, at most 8; empty lists and a reply that is no object give {}.
 */
export function parseSubServices(reply: string): Record<string, string[]> {
  let out: unknown;
  try {
    out = JSON.parse(reply.trim().replace(/^```\w*\n?|```$/g, "").trim());
  } catch {
    return {};
  }
  const obj = out && typeof out === "object" && !Array.isArray(out) ? (out as Record<string, unknown>) : {};
  const source = obj.subServices && typeof obj.subServices === "object" && !Array.isArray(obj.subServices) ? (obj.subServices as Record<string, unknown>) : obj;
  const entries = Object.entries(source)
    .slice(0, 30)
    .map(([name, v]) => [name.trim(), Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 100)).filter(Boolean))].slice(0, 8) : []] as const)
    .filter(([name, list]) => name && list.length);
  return Object.fromEntries(entries);
}

/** One idea above the AI Editor's message box: what the button says and the request it sends. */
export type Chip = { label: string; prompt: string };

/** The AI's ideas (a JSON array, fenced or not): at most 6, short labels, one per label; a bad reply gives none. */
export function parseChips(reply: string): Chip[] {
  let out: unknown;
  try {
    out = JSON.parse(reply.slice(reply.indexOf("["), reply.lastIndexOf("]") + 1));
  } catch {
    return [];
  }
  const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  const seen = new Set<string>();
  return (Array.isArray(out) ? out : [])
    .map((c) => ({ label: text(c?.label), prompt: text(c?.prompt).slice(0, 600) }))
    // A slash would start a command.
    .filter((c) => c.label && c.label.length <= 40 && c.prompt && !c.prompt.startsWith("/") && !seen.has(c.label.toLowerCase()) && seen.add(c.label.toLowerCase()))
    .slice(0, 6);
}
