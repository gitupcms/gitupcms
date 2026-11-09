# Comments plugin

Comments for WuppyCMS sites: a widget sites embed with one `<script>`, sign-in for commenters, moderation,
email notifications. The data lives only in the CMS database.

## Layout

| Path | What |
| --- | --- |
| `index.ts` | Astro integration: adds every page and API route below at its URL |
| `lib/comments.ts` | Service: sites, comments, likes, commenters, settings |
| `lib/schema.ts` | The plugin's tables (created on first import) |
| `lib/auth.ts` | Commenter sign-in (better-auth, separate from CMS users) |
| `lib/rules.ts`, `lib/mail.ts` | Rules with no I/O (body cleanup, allowed origins, mentions, rate limits), notification emails |
| `components/` | Admin islands (moderation, commenters, settings) |
| `pages/admin.astro` | `/<owner>/<repo>/<branch>/comments` admin screen |
| `pages/sign-in.astro`, `signed-in.astro`, `notifications.astro` | Commenter popup and unsubscribe pages |
| `api/admin.ts` | `POST /api/<owner>/<repo>/<branch>/comments` (admin actions) |
| `api/site.ts` | `/api/comments/<key>/…` (the widget's API, CORS) |
| `api/auth.ts` | `/api/comments/auth/…` (commenter auth) |
| `api/embed.ts` + `embed.js` | `/comments/embed.js` (the built widget) |
| `widget/` | Widget source; `pnpm build:widget` builds it into `embed.js` |

## Install

```js
// astro.config.mjs
import comments from "./src/plugins/comments/index.ts";
export default defineConfig({ integrations: [comments()] });
```

The plugin uses these CMS modules: `lib/db`, `lib/github`, `lib/integrations`, `lib/email`, `lib/smtp`,
`lib/plugins` (on/off per site), `lib/site`, `lib/review`, `lib/api`, `lib/post`, `layouts/Base.astro`,
`layouts/Repo.astro` and `components/ui/*`.

The CMS refers back to it in three places: the sidebar (`layouts/Repo.astro`, pending count), turning the plugin on
(`api/.../plugins.ts`, `ensureSite`) and the AI Editor's comments component (`api/.../visual/edit.ts`).
