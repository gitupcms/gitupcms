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
      actions: z.record(z.string(), z.string()).optional(),
      navMenus: z.record(z.string(), z.any()).optional(),
      cta: z.record(z.string(), z.string()).optional(),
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
      contact: z
        .object({
          nameLabel: z.string(),
          namePlaceholder: z.string(),
          emailLabel: z.string(),
          emailPlaceholder: z.string(),
          siteLabel: z.string(),
          sitePlaceholder: z.string(),
          messageLabel: z.string(),
          messagePlaceholder: z.string(),
          submitLabel: z.string(),
          note: z.string(),
        })
        .optional(),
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

const features = defineCollection({
  loader: glob({ base: "./src/content/features", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    badge: z.string().default("Feature"),
    heroTitle: z.string(),
    heroText: z.string(),
    primaryLabel: z.string().default("Connect your site, free"),
    secondaryLabel: z.string().default("Set up with your agent"),
    order: z.number().default(0),
  }),
});

const agents = defineCollection({
  loader: glob({ base: "./src/content/agents", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    badge: z.string().default("Agents and MCP"),
    heroTitle: z.string(),
    heroText: z.string(),
    primaryLabel: z.string().default("Connect an agent"),
    secondaryLabel: z.string().default("Copy connector URL"),
    logo: z.string().optional(),
    category: z.enum(["assistant", "coding", "personal"]).default("assistant"),
    order: z.number().default(0),
  }),
});

const audiences = defineCollection({
  loader: glob({ base: "./src/content/audiences", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    badge: z.string(),
    heroTitle: z.string(),
    heroText: z.string(),
    primaryLabel: z.string().default("Connect your site, free"),
    secondaryLabel: z.string().default("Set up with your agent"),
    order: z.number().default(0),
  }),
});

const frameworks = defineCollection({
  loader: glob({ base: "./src/content/frameworks", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    badge: z.string(),
    heroTitle: z.string(),
    heroText: z.string(),
    primaryLabel: z.string().default("Connect your site, free"),
    secondaryLabel: z.string().default("Set up with your agent"),
    logo: z.string().optional(),
    command: z.string().optional(),
    order: z.number().default(0),
  }),
});

const comparisons = defineCollection({
  loader: glob({ base: "./src/content/comparisons", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    competitor: z.string(),
    category: z.string().default("CMS"),
    reviewed: z.string().optional(),
    order: z.number().default(0),
  }),
});

const docs = defineCollection({
  loader: glob({ base: "./src/content/docs", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    group: z.string().default("Getting Started"),
    order: z.number().default(0),
    updated: z.string().optional(),
  }),
});

const glossary = defineCollection({
  loader: glob({ base: "./src/content/glossary", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    category: z.string().default("Ways to build a website"),
    order: z.number().default(0),
  }),
});

const prompts = defineCollection({
  loader: glob({ base: "./src/content/prompts", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    category: z.string().default("Client handoff"),
    tools: z.array(z.string()).default([]),
    order: z.number().default(0),
  }),
});

const tools = defineCollection({
  loader: glob({ base: "./src/content/tools", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    action: z.string().default("Open tool"),
    order: z.number().default(0),
  }),
});

const changelog = defineCollection({
  loader: glob({ base: "./src/content/changelog", pattern: "**/*.md" }),
  schema: z.object({
    // URL in this language (`isitma`); without it the file name is the URL.
    urlSlug: z.string().optional(),
    title: z.string(),
    description: z.string(),
    version: z.string(),
    date: z.coerce.date(),
    order: z.number().default(0),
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
    category: z.string().default("Guides"),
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
  features,
  agents,
  audiences,
  frameworks,
  comparisons,
  docs,
  glossary,
  prompts,
  tools,
  changelog,
  posts,
  menus,
  menuLocations,
  pageSettings,
};
