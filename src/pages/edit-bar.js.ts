import type { APIRoute } from "astro";
import code from "../editbar/edit-bar.js?raw";
import en from "../lib/i18n/en.ts";
import de from "../lib/i18n/de.ts";
import fr from "../lib/i18n/fr.ts";
import es from "../lib/i18n/es.ts";
import pt from "../lib/i18n/pt.ts";
import it from "../lib/i18n/it.ts";
import tr from "../lib/i18n/tr.ts";
import { isLang, type Lang } from "../lib/i18n";

const pick = (messages: Record<string, string>) => Object.fromEntries(Object.entries(messages).filter(([key]) => key.startsWith("editbar.")));
const TEXTS: Record<Lang, Record<string, string>> = { en: pick(en), de: pick(de), fr: pick(fr), es: pick(es), pt: pick(pt), it: pick(it), tr: pick(tr) };

export const GET: APIRoute = ({ url }) => {
  const lang = url.searchParams.get("lang");
  const text = TEXTS[isLang(lang) ? lang : "en"];
  const body = `window.__gitupcmsEditText = ${JSON.stringify(text).replace(/</g, "\\u003c")};\n${code}`;
  return new Response(body, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300" } });
};
