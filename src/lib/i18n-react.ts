import { isLang, translator, type Key, LANGS } from "./i18n";

/** For React islands: the page language (`<html lang>`, set by the server) and a `t()` for it. The language menu reloads the page, so no state is needed. Islands are `client:only`, so `document` always exists. */
export const t = (key: Key, vars?: Record<string, string | number>) => {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang;
  return translator(isLang(lang) ? lang : "en")(key, vars);
};
export { type Key };

/** The admin's language by its own name ("Türkçe"), for prompts whose answer the admin reads. */
export const langName = () => LANGS[isLang(document.documentElement.lang) ? document.documentElement.lang : "en"];
