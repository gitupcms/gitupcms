import en from "./i18n/en.ts";
import de from "./i18n/de.ts";
import fr from "./i18n/fr.ts";
import es from "./i18n/es.ts";
import pt from "./i18n/pt.ts";
import it from "./i18n/it.ts";
import tr from "./i18n/tr.ts";

/** The admin panel's languages. Anything new in the panel must be written in all of them (en first, the others typed against it). */
export const LANGS = { en: "English", de: "Deutsch", fr: "Français", es: "Español", pt: "Português", it: "Italiano", tr: "Türkçe" } as const;
export type Lang = keyof typeof LANGS;
export type Messages = Record<keyof typeof en, string>;
export type Key = keyof Messages;

const messages: Record<Lang, Messages> = { en, de, fr, es, pt, it, tr };

export const isLang = (value: unknown): value is Lang => typeof value === "string" && Object.hasOwn(LANGS, value);
/** The language from the `lang` cookie; English when it is missing or unknown. */
export const langFromCookie = (cookies: string | null): Lang => {
  const value = cookies?.match(/(?:^|;\s*)lang=([^;]+)/)?.[1];
  return isLang(value) ? value : "en";
};

/** `t("nav.pages")`, with `{n}`-style placeholders filled from `vars`. */
export const translator = (lang: Lang) => (key: Key, vars?: Record<string, string | number>) =>
  messages[lang][key].replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? `{${name}}`));

/** An error for the user thrown where the request's language isn't known: English message, translated where it is caught (`errorText`). */
export class TextError extends Error {
  key: Key;
  vars?: Record<string, string | number>;
  constructor(key: Key, vars?: Record<string, string | number>) {
    super(translator("en")(key, vars));
    this.key = key;
    this.vars = vars;
  }
}
export const errorText = (t: (key: Key, vars?: Record<string, string | number>) => string, e: any): string => (e instanceof TextError ? t(e.key, e.vars) : String(e?.message ?? e));
