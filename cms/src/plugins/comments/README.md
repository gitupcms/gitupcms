# Comments plugin

Comments for WuppyCMS sites: a widget sites embed with one `<script>`, sign-in for commenters, moderation,
email notifications. The data lives only in the CMS database.

## Layout

| Path | What |
| --- | --- |
| `index.ts` | Astro integration: adds every page and API route below at its URL |
| `lib/comments.ts` | Service: sites, comments, likes, commenters, settings |
| `lib/admin.ts` | The admin panel's actions (moderation, settings, export, delete), called by both hosts' APIs |
| `lib/schema.ts` | The plugin's tables (created on first import) |
| `lib/auth.ts` | Commenter sign-in (better-auth, separate from CMS users) |
| `lib/rules.ts`, `lib/mail.ts` | Rules with no I/O (body cleanup, allowed origins, mentions, rate limits), notification emails |
| `components/AdminPanel.astro` | The admin screen (overview, moderation, users, settings, install), used by both hosts |
| `components/*.tsx` | Its islands (moderation, commenters, settings) |
| `pages/admin.astro` | CMS only: `/<owner>/<repo>/<branch>/comments`, AdminPanel plus committing the component |
| `pages/sign-in.astro`, `signed-in.astro`, `notifications.astro` | Commenter popup and unsubscribe pages |
| `api/admin.ts` | CMS only: `POST /api/<owner>/<repo>/<branch>/comments` (permissions, then lib/admin.ts) |
| `api/site.ts` | `/api/comments/<key>/…` (the widget's API, CORS) |
| `api/auth.ts` | `/api/comments/auth/…` (commenter auth) |
| `api/embed.ts` + `embed.js` | `/comments/embed.js` (the built widget) |
| `widget/` | Widget source; `pnpm build:widget` builds it into `embed.js` |

## Two hosts: WuppyCMS and Gitupcms

The same code runs as a WuppyCMS plugin and as **Gitupcms**, the open-source self-hosted comments app
([gitupcms/gitupcms-comments](https://github.com/gitupcms/gitupcms-comments), `../../../../gitupcms` in the monorepo).
WuppyCMS takes it from npm: `@gitupcms/comments` is pinned in `cms/package.json` and `pnpm sync` in `cms/` copies
its comments here (all but `pages/admin.astro`, `api/admin.ts` and this README, which are WuppyCMS only).
`pnpm check` fails when a copy differs. To change the comments: edit Gitupcms, publish a new version, bump it here,
`pnpm install`, `pnpm sync`. WuppyCMS changes only the design, through its own `components/ui` and styles.
Shared code reaches its host only through the modules listed below; Gitupcms has its own small versions of them.
The name commenters see comes from `lib/brand.ts`.

## Install

```js
// astro.config.mjs
import comments from "./src/plugins/comments/index.ts";
export default defineConfig({ integrations: [comments()] }); // Gitupcms: comments({ cmsAdmin: false })
```

The plugin uses these CMS modules: `lib/db`, `lib/github` (HttpError), `lib/integrations` (encrypt/decrypt), `lib/brand`, `lib/email`, `lib/smtp`,
`lib/plugins` (on/off per site), `lib/post`, `layouts/Base.astro` and `components/ui/*`; the CMS-only files also use
`lib/site`, `lib/review`, `lib/api` and `layouts/Repo.astro`.

The CMS refers back to it in three places: the sidebar (`layouts/Repo.astro`, pending count), turning the plugin on
(`api/.../plugins.ts`, `ensureSite`) and the AI Editor's comments component (`api/.../visual/edit.ts`).
