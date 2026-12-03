import { i18n } from 'astro:config/client'
import { getCollection, getEntry, type CollectionEntry } from 'astro:content'
import { entryUrlSlug, localizePath, sectionParams } from '@/components/i18n/languages'

const configured = (i18n?.locales ?? []).map((l) => (typeof l === 'string' ? l : l.path))
export const DEFAULT_LOCALE = i18n?.defaultLocale ?? configured[0] ?? 'en'
export const prefixDefault = typeof i18n?.routing === 'object' && Boolean((i18n.routing as { prefixDefaultLocale?: boolean }).prefixDefaultLocale)

/** Locales with a `site/<locale>.json` that astro.config also lists (all of them when i18n is off). */
export const locales = async () => {
  const ids = (await getCollection('site')).map((e) => e.id)
  return configured.length ? configured.filter((l) => ids.includes(l)) : ids.filter((l) => l === DEFAULT_LOCALE)
}

/** The `[...locale]` URL segment: none for the default locale unless it's prefixed. */
export const segment = (locale: string) => (locale === DEFAULT_LOCALE && !prefixDefault ? undefined : locale)

/** Root-relative link to `path` (English sections: `/services/x/`) in `locale`, its section translated by src/content/paths.json. */
export const href = (locale: string, path = '/') => {
  const s = segment(locale)
  const local = localizePath(locale, path)
  return s ? `/${s}${local === '/' ? '/' : local}` : local
}

/** getStaticPaths params of a page in `locale`: the language folder and the translated section folders (`[services]`). */
export const params = (locale: string) => ({ ...sectionParams(locale), locale: segment(locale) })

/** getStaticPaths for pages under `[...locale]`. */
export const localePaths = async () => (await locales()).map((locale) => ({ params: params(locale), props: { locale } }))

export const siteText = async (locale: string) => (await getEntry('site', locale))!.data
/**
 * The menu shown at a display location (Menus in WuppyCMS), in a language, else the default language's.
 * A location without an assignment shows the menu of the same name. Links starting with "/" are relative to the language's root.
 */
export const menu = async (locale: string, location: string) => {
  const key = (await getEntry('menuLocations', location))?.data.menu ?? location
  return (await getEntry('menus', locale))?.data[key] ?? (await getEntry('menus', DEFAULT_LOCALE))?.data[key] ?? []
}
export const menuHref = (locale: string, url: string) => (url.startsWith('/') && !url.startsWith('//') ? href(locale, url) : url)
export const settings = async () => (await getEntry('settings', 'site'))!.data

/** Entries of a per-locale collection (`<locale>/<slug>`) in `locale`, with their slug. */
type LocalizedCollection = 'services' | 'locations' | 'posts'

export const localized = async <C extends LocalizedCollection>(collection: C, locale: string) =>
  (await getCollection(collection, (e) => e.id.startsWith(`${locale}/`))).map((e) => ({ ...e, slug: e.id.slice(locale.length + 1) }) as CollectionEntry<C> & { slug: string })

/** Locales this entry (by slug) is translated into, for the language switcher and hreflang. */
export const translations = async (collection: LocalizedCollection, slug: string) => {
  // Drafts are not built, so they are not a translation to link to.
  const ids = new Set((await getCollection(collection)).filter((e) => !(e.data as { draft?: boolean }).draft).map((e) => e.id))
  return (await locales()).filter((l) => ids.has(`${l}/${slug}`))
}

/** getStaticPaths for `[...locale]/<collection>/[slug]` pages. */
export const entryPaths = async <C extends LocalizedCollection>(collection: C) =>
  (await Promise.all((await locales()).map(async (locale) => (await localized(collection, locale)).map((entry) => ({ params: { ...params(locale), slug: entryUrlSlug(locale, collection, entry.slug) }, props: { locale, entry } }))))).flat()

/** Right-to-left scripts among the supported languages. */
export const dir = (locale: string) => (['ar', 'fa', 'he', 'ur'].includes(locale.split('-')[0]) ? 'rtl' : 'ltr')

export const phoneHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`
export const whatsappHref = (number: string, message: string) => `https://wa.me/${number}?text=${encodeURIComponent(message)}`
