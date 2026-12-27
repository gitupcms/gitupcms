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
      navMenus: z.record(z.string(), z.any()).optional(),
      topbar: z
        .object({
          address: z.string(),
          hours: z.string(),
          phone: z.string(),
        })
        .optional(),
      videos: z
        .object({
          items: z.array(z.object({ title: z.string(), image: z.string() })),
        })
        .optional(),
      actions: z.record(z.string(), z.string()).optional(),
      home: z.record(z.string(), z.any()).optional(),
      testimonials: z
        .object({
          label: z.string(),
          title: z.string(),
          intro: z.string(),
          items: z.array(
            z.object({
              name: z.string(),
              role: z.string(),
              quote: z.string(),
              avatar: z.string().optional(),
              rating: z.number().optional(),
            }),
          ),
        })
        .optional(),
      contact: z.record(z.string(), z.string()).optional(),
      pages: z.record(z.string(), z.any()).optional(),
      footer: z.record(z.string(), z.any()).optional(),
      notFound: z.object({ title: z.string(), text: z.string(), home: z.string() }).optional(),
    })
    .passthrough(),
});

const settings = defineCollection({
  loader: glob({ base: "./src/content/settings", pattern: "*.json" }),
  schema: z.object({
    brand: z.string(),
    // Path in public/ (/brand/logo.png); empty: the name as text.
    logo: z.string().optional(),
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

const treatments = defineCollection({
  loader: glob({ base: "./src/content/treatments", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    badge: z.string().default("Treatment"),
    heroTitle: z.string(),
    heroText: z.string(),
    icon: z.string().default("lucide:stethoscope"),
    image: z.string().optional(),
    duration: z.string().optional(),
    order: z.number().default(0),
  }),
});

const doctors = defineCollection({
  loader: glob({ base: "./src/content/doctors", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    role: z.string(),
    description: z.string(),
    image: z.string().optional(),
    order: z.number().default(0),
    credentials: z.array(z.string()).default([]),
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
    category: z.string().default("Dental health"),
    readingTime: z.string().optional(),
    image: z.string().optional(),
  }),
});

const menuLink = z.object({ label: z.string(), href: z.string() });
const menus = defineCollection({
  loader: glob({ base: "./src/content/menus", pattern: "*.json" }),
  schema: z.record(z.string(), z.array(menuLink.extend({ type: z.string().optional(), children: z.array(menuLink).optional() }))),
});

const menuLocations = defineCollection({
  loader: file("./src/content/menu-locations.json"),
  schema: z.object({ menu: z.string() }),
});

const pageSettings = defineCollection({ loader: file("./src/content/page-settings.json") });

export const collections = {
  site,
  settings,
  treatments,
  doctors,
  posts,
  menus,
  menuLocations,
  pageSettings,
};
