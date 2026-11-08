import { getCollection } from "astro:content";

export type LocalizedCollection =
  | "features"
  | "agents"
  | "audiences"
  | "frameworks"
  | "comparisons"
  | "docs"
  | "glossary"
  | "prompts"
  | "tools"
  | "changelog"
  | "posts";

export const entries = async (collection: LocalizedCollection, locale: string): Promise<any[]> =>
  (await getCollection(collection, (entry) => entry.id.startsWith(`${locale}/`))).map((entry) => ({
    ...entry,
    slug: entry.id.slice(locale.length + 1),
  }));

export const entryPaths = async (collection: LocalizedCollection) => {
  const { locales, segment } = await import("@/lib/i18n");
  return (
    await Promise.all(
      (await locales()).map(async (locale) =>
        (await entries(collection, locale)).map((entry) => ({
          params: { locale: segment(locale), slug: entry.slug },
          props: { locale, entry },
        })),
      ),
    )
  ).flat();
};
