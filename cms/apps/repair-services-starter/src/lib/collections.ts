import { getCollection } from "astro:content";
import { entryUrlSlug } from "@/components/i18n/languages";

export type LocalizedCollection = "services" | "locations" | "posts";

export const entries = async (collection: LocalizedCollection, locale: string): Promise<any[]> =>
  (await getCollection(collection, (entry) => entry.id.startsWith(`${locale}/`))).map((entry) => ({
    ...entry,
    slug: entry.id.slice(locale.length + 1),
  }));

export const entryPaths = async (collection: LocalizedCollection) => {
  const { locales, params } = await import("@/lib/i18n");
  return (
    await Promise.all(
      (await locales()).map(async (locale) =>
        (await entries(collection, locale)).map((entry) => ({
          params: { ...params(locale), slug: entryUrlSlug(locale, collection, entry.slug) },
          props: { locale, entry },
        })),
      ),
    )
  ).flat();
};

/** Services in their `order`. */
export const services = async (locale: string) => (await entries("services", locale)).sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.slug.localeCompare(b.slug));

/** The service file a menu link points to (`/services/heating/#boiler` → heating). */
export const serviceId = (path: string | undefined) => /^\/services\/([^/#?]+)/.exec(path ?? "")?.[1];

/** A sub-service's anchor on its service page (`#boiler-repairs`); Gitupcms's menu builder writes the same ids. */
export const subId = (name: string, index: number) =>
  name.toLowerCase().replace(/ı/g, "i").replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "") || `sub-${index + 1}`;
