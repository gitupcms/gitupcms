import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import { z } from "astro/zod";

const site = defineCollection({
  loader: glob({ base: "./src/content/site", pattern: "*.json" }),
  schema: z
    .object({
      meta: z.object({
        title: z.string(),
        description: z.string(),
        locale: z.string().optional(),
      }),
      nav: z.record(z.string(), z.string()).optional(),
      mega: z.record(z.string(), z.any()).optional(),
      search: z.record(z.string(), z.string()).optional(),
      topbar: z
        .object({
          notice: z.string(),
          hours: z.string(),
        })
        .optional(),
      promo: z.object({ strong: z.string(), text: z.string() }).optional(),
      actions: z.record(z.string(), z.string()).optional(),
      hero: z
        .object({
          title: z.string(),
          text: z.string(),
          image: z.string(),
          mobileImage: z.string().optional(),
          formLabel: z.string(),
          formValue: z.string(),
          formCta: z.string(),
          features: z.array(z.object({ label: z.string() })),
        })
        .optional(),
      services: z.record(z.string(), z.string()).optional(),
      emergency: z.record(z.string(), z.string()).optional(),
      testimonials: z
        .object({
          label: z.string(),
          title: z.string(),
          intro: z.string(),
          introStrong: z.string().optional(),
          introAfter: z.string().optional(),
          items: z.array(
            z.object({
              name: z.string(),
              role: z.string(),
              project: z.string(),
              quote: z.string(),
              avatar: z.string().optional(),
              rating: z.number().optional(),
            }),
          ),
        })
        .optional(),
      stats: z
        .object({
          title: z.string(),
          items: z.array(z.object({ value: z.string(), text: z.string(), image: z.string().optional() })),
          accreditations: z.array(z.object({ name: z.string(), note: z.string().optional() })),
        })
        .optional(),
      locations: z
        .object({
          badge: z.string(),
          title: z.string(),
          intro: z.string(),
          areas: z.string(),
          servicesIn: z.string(),
          whereWeOffer: z.string(),
          faq: z.string(),
          directions: z.string(),
          all: z.string().optional(),
          wordmark: z.string().optional(),
          bandTitle: z.string().optional(),
          text: z.string().optional(),
          linkLabel: z.string().optional(),
          linkHref: z.string().optional(),
          placeholder: z.string().optional(),
          cta: z.string().optional(),
          image: z.string().optional(),
          imageAlt: z.string().optional(),
        })
        .passthrough(),
      why: z
        .object({
          eyebrow: z.string(),
          title: z.string(),
          items: z.array(z.object({ title: z.string(), text: z.string(), image: z.string() })),
        })
        .optional(),
      offer: z.record(z.string(), z.string()).optional(),
      blog: z.record(z.string(), z.string()).optional(),
      finalCta: z.record(z.string(), z.string()).optional(),
      contact: z
        .object({
          label: z.string(),
          title: z.string(),
          intro: z.string(),
          form: z.object({
            name: z.string(),
            phone: z.string(),
            email: z.string(),
            postcode: z.string(),
            service: z.string(),
            message: z.string(),
            submit: z.string(),
            note: z.string(),
          }),
          details: z.array(z.object({ label: z.string(), value: z.string() })),
        })
        .optional(),
      about: z.record(z.string(), z.any()).optional(),
      pages: z.record(z.string(), z.any()).optional(),
      footer: z.record(z.string(), z.any()).optional(),
      notFound: z.object({ title: z.string(), text: z.string(), home: z.string() }).optional(),
      // Short labels used across pages (breadcrumbs, card links, carousel buttons).
      common: z.record(z.string(), z.string()).optional(),
    })
    .passthrough(),
});

const settings = defineCollection({
  loader: glob({ base: "./src/content/settings", pattern: "*.json" }),
  schema: z.object({
    brand: z.string(),
    // Path in public/ (/brand/logo.png); empty: the name as text.
    logo: z.string().optional(),
    tagline: z.string().optional(),
    phone: z.string(),
    email: z.string(),
    address: z.string(),
    whatsapp: z.string(),
    googleReviewsUrl: z.string(),
    googleRating: z.string().optional(),
    facebook: z.string(),
    instagram: z.string(),
    youtube: z.string(),
  }),
});

const services = defineCollection({
  loader: glob({ base: "./src/content/services", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    badge: z.string().default("Service"),
    heroTitle: z.string(),
    heroText: z.string(),
    icon: z.string().default("lucide:wrench"),
    image: z.string().optional(),
    duration: z.string().optional(),
    order: z.number().default(0),
    // Sub-services: listed on the page (each with an `#id`) and under the service in the header menu.
    subs: z.array(z.string()).optional(),
  }),
});

/** Service-area pages: one per place the business serves. */
const locations = defineCollection({
  loader: glob({ base: "./src/content/locations", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    place: z.string(),
    tldr: z.string(),
    order: z.number().default(0),
    faqs: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
    areaType: z.string().optional(),
    parent: z.string().optional(),
    country: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

const posts = defineCollection({
  loader: glob({ base: "./src/content/posts", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    publishedAt: z.coerce.date(),
    category: z.string().default("Home care"),
    readingTime: z.string().optional(),
    image: z.string().optional(),
  }),
});

const menuLink = z.object({ label: z.string(), href: z.string() });
// Three levels: "Repairs" → its services → their sub-services.
const menuChild = menuLink.extend({ children: z.array(menuLink).optional() });
const menus = defineCollection({
  loader: glob({ base: "./src/content/menus", pattern: "*.json" }),
  schema: z.record(
    z.string(),
    z.array(menuLink.extend({ type: z.string().optional(), children: z.array(menuChild).optional() })),
  ),
});

const menuLocations = defineCollection({
  loader: file("./src/content/menu-locations.json"),
  schema: z.object({ menu: z.string() }),
});

const pageSettings = defineCollection({ loader: file("./src/content/page-settings.json") });

export const collections = {
  site,
  settings,
  services,
  locations,
  posts,
  menus,
  menuLocations,
  pageSettings,
};
