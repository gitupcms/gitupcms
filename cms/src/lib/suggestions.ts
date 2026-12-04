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
