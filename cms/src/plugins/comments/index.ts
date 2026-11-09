/**
 * WuppyCMS Comments: self-hosted comments for Astro sites. Everything of the plugin lives in this folder; this
 * integration adds its pages and API to the CMS (astro.config.mjs → integrations: [comments()]).
 */
import type { AstroIntegration } from "astro";

const ROUTES: [pattern: string, file: string][] = [
  // CMS: the site's Comments page and its API (moderation, commenters, settings).
  ["/[owner]/[repo]/[branch]/comments", "./pages/admin.astro"],
  ["/api/[owner]/[repo]/[branch]/comments", "./api/admin.ts"],
  // Sites: the widget, its API, commenter sign-in and the email unsubscribe page.
  ["/comments/embed.js", "./api/embed.ts"],
  ["/api/comments/[key]/[...path]", "./api/site.ts"],
  ["/api/comments/auth/[...all]", "./api/auth.ts"],
  ["/comments/sign-in", "./pages/sign-in.astro"],
  ["/comments/signed-in", "./pages/signed-in.astro"],
  ["/comments/notifications", "./pages/notifications.astro"],
];

export default (): AstroIntegration => ({
  name: "wuppycms-comments",
  hooks: {
    "astro:config:setup": ({ injectRoute }) => {
      for (const [pattern, file] of ROUTES) injectRoute({ pattern, entrypoint: new URL(file, import.meta.url), prerender: false });
    },
  },
});
