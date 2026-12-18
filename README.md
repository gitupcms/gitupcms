# Gitupcms

A git-based CMS for Astro sites that needs no setup in the site itself. It is a Pages CMS alternative built with Astro, SQLite, Bejamas UI and nanostores.

Pages CMS needs a `.pages.yml` file in every repo. Gitupcms reads what the Astro project already has:

| Source | What we take from it |
| --- | --- |
| `src/content.config.ts` (or legacy `src/content/config.ts`) | Collections with a `glob()` loader (`base`, `pattern` string or array, `!` excludes; md, mdx, mdoc, json, yaml, toml). Zod schema → field types, required/optional, defaults, `z.enum` options, `reference()` (Astro entry ids), `image()`; schemas in variables and `.extend/.pick/.omit/.partial`, `...x.shape` spreads. Keys the schema does not list are not shown (Zod drops them) unless it is loose (`z.looseObject`, `.passthrough()`); with no schema, fields come from the entries. Same rules as [Astro](https://docs.astro.build/en/guides/content-collections/): no loader means Astro loads nothing, so neither do we |
| `file()` loader collections | "Site data" (navigation, footer, settings): one JSON/YAML/TOML file. The plain array/keyed-object shape is a list of entries; parsers `(t) => JSON.parse(t).part` and `(t) => ({ id: JSON.parse(t).part })` edit one part, also with the site's own parse call (`yaml.load`, smol-toml `parse`). A `glob()` of one named data file (`pattern: 'settings.yaml'`) is one settings object in any format, no parser; Configure site writes new settings objects that way. Custom parsers stay read-only |
| `src/content/<folder>/` | Only with `legacy.collectionsBackwardsCompat` in astro.config: loader-less collections and undeclared folders, as Astro does |
| Frontmatter of existing entries | Fields missing from the schema (string, text, number, boolean, date, image, list, object) |
| Most common file extension | `.md` / `.mdx` / `.json` / `.yaml` for new entries |
| `public/images`, `public/img`, `public/uploads`, `public/assets`, `src/assets/images`, `src/assets`, `public` | Media folder (first one that exists) |

Image fields store `/images/x.png` for `public/` media, and a path relative to the entry (`../../assets/x.png`) for `src/` media, which is what Astro's `image()` needs.

## Run

```bash
cp .env.example .env   # GitHub OAuth app + BETTER_AUTH_SECRET
pnpm install
pnpm dev               # http://localhost:4321
```

Or with Docker: `docker compose up -d --build` (data in the `gitupcms-data` volume).

The GitHub OAuth callback URL is `<BETTER_AUTH_URL>/api/auth/callback/github`. SQLite tables are created on boot.

## Layout

- `src/lib/detect.ts`: zero-config detection (no I/O, tested in `detect.test.ts`)
- `src/lib/github.ts`: tree + batched GraphQL blob reads (cached in SQLite by sha), commits
- `src/lib/site.ts`: per-request repo context used by pages and API routes
- `src/lib/workspaces.ts`: workspaces (one per GitHub user), websites, invite links and member roles (admin / reviewer / editor / viewer, all or selected sites). Members work through the owner's GitHub token and are the commit author; people without GitHub sign in with an email code.
- `src/lib/integrations.ts`: S3 / Cloudflare R2 credentials per workspace, encrypted with a key derived from `BETTER_AUTH_SECRET` (changing the secret means adding them again)
- `src/components/configure/` + `api/.../config.ts`: the **Configure site** dialog (sidebar → Configuration, `?configure=<section>`, admins): Your site (`site` + sitemap discovery), Content and Site data (collections, fields), Languages (`i18n`), Media, Publishing. Content, site data and languages are committed to `src/content.config.ts` / `astro.config.*` in one commit, editing only the changed collections and keys; fields written with chains/variables keep their source unless changed, and complex schemas are read-only. When the repo tracks `.astro/collections/` (Astro's own JSON Schemas from `astro sync`), detection reads the exact fields from there instead of guessing from the code; "Use Astro's schema files" changes `.gitignore` to allow it. Unsaved edits are kept in the browser. Labels, descriptions, media libraries and publishing are stored in SQLite (`src/lib/siteconfig.ts`).
- Media libraries: repo folders, a workspace R2/S3 integration (`src/lib/s3.ts`, SigV4, path-style, paged listing), or external URLs (editors paste links, optionally limited to a prefix). Repo libraries have a link style (site path, folder-relative, CDN, custom); repo and bucket libraries have size and type limits. The entry image picker has a tab per library and uploads to buckets.
- Language kit (`kit/i18n/` → the site's `src/components/i18n/`, `src/lib/i18nkit.ts`): `<LanguageSwitcher />` and `<Hreflang />`, built only on `astro:config/client` (Astro ≥ 5.7), so they follow Languages. Hreflang lists a page's languages only where that locale's page file exists (self-reference, return tags, `x-default` = default locale, needs `site`); other locales get Astro's `fallback` to the default locale (redirect), so switcher links never 404. Installing it (Languages → "Add a language switcher and hreflang tags", or picking languages when creating from a template) adds `<Hreflang />` before `</head>` in layouts that don't already write hreflang, makes `<html lang>` follow `Astro.currentLocale`, and replaces a `{/* gitupcms:language-switcher */}…{/* /gitupcms:language-switcher */}` placeholder with the switcher; other sites place `<LanguageSwitcher />` themselves.
- Multilingual templates: a template whose astro.config lists `i18n.locales` (the business starter has content in 25 languages) offers only those languages when you create a site. The new site keeps the picked one(s): `src/content/<collection>/<locale>/` and `<locale>.json` of the others are deleted and `i18n` is rewritten (no fallback, every kept language has its pages).
- Comments in the starter templates: their blog post pages render `<GitupcmsComments />` (`src/components/GitupcmsComments.astro`, an empty placeholder in the template). `createFromTemplate` (`src/lib/templates.ts`) creates the site's comment record (`ensureSite`), writes the real component with its key and switches the Comments plugin on. `planUpdate` (`src/lib/templateupdate.ts`) adds that file when missing but never replaces or removes it, so a template update cannot drop the key. Sites created before this have no comments until the component is added from Comments → Install.
- Locale folders: in a repo without `i18n`, Configure site → Languages finds Astro's locale folders (`src/pages/de/`, `src/content/blog/de/`) and turns them on as the locales; a default locale with no folder is guessed as `en`.
- Languages → Enable moves a collection's entries into `<base>/<defaultLocale>/` in the config commit (the pattern becomes `**/…` so Astro still loads them; entry ids change).
- `src/lib/review.ts`: "Review before publishing": each entry's saves go to `gitupcms/<collection>/<slug>` with a pull request, AI Editor changes to `gitupcms/visual/<id>`; reviewers (new role), admins and owners approve the latest commit (approvals in SQLite); Publish squash-merges that commit and deletes the branch; Discard closes it. Site → Reviews lists every open review; collection lists mark entries "In review". Each review links its preview deployment: a URL template (`{branch}`, `{number}`) or what the host reported to GitHub (deployments, then commit statuses). New media uploads stay direct (nothing links them yet); replacing, moving and deleting media need a reviewer.
- `src/components/settings/`: the workspace settings dialog (General, Members, Websites, Integrations), opened with `?settings=<section>`
- `src/pages/`: Astro pages (Bejamas UI) and `api/` routes
- `src/components/editor/`: the React island for editing entries (nanostores state). The SEO sidebar (`seo.ts`) finds title, description, slug, tags, OG image and date fields by name and checks lengths, word count, headings, keyword density, image alt text, links and JSON-LD in the theme (`structuredDataFile`). JSON/YAML entries without a body are scored on their text values. "Fix with AI" rewrites the title, description or slug field through any OpenAI-compatible endpoint (`AI_API_KEY`; `AI_BASE_URL` and `AI_MODEL` default to 9router's `ag/gemini-3.8-flash-high`, see `src/lib/ai.ts`); nothing is committed until Save.
- `src/lib/media.ts` + `src/components/media/`: the media library. Size comes from the tree, the date from the last commit (cached in SQLite by blob sha), and "Used in" from content entries and source files that mention the file name. Title, alt text, caption and credit are kept in SQLite, not committed. Moving, converting to WebP, replacing, cropping and cleaning up are each one commit, and moves rewrite references (`/images/x.png` or relative paths, not `@/` aliases).
- `src/components/collection/`: the collection browser island. A split view with a list on the left (search, All/Published/Drafts tabs, sort, table view) and the selected entry's fields and excerpt on the right. Publish/Unpublish flips the `draft` field in one commit (`PATCH entries`).
- `src/components/visual/` + `src/lib/visual.ts`: the AI Editor (Site → AI Editor). The site is shown in an iframe through `/api/.../visual/preview` with its scripts removed. **Select** elements and describe a change: the AI gets the matching source files (`.astro`, `.tsx`, content) and returns search/replace edits, shown live in the preview; "Apply & commit" writes them in one commit (refused if a file changed meanwhile). Images attached with "Add media" are shown to the model and, if the edits use them, committed to the media folder with the change. Chats are kept per site in the browser (History). While the AI works, the chat shows its plan, the files it read and its reasoning (streamed as NDJSON; reasoning appears only if the endpoint sends `reasoning_content`). Applied changes and published text edits have **Undo**: it commits the previous file versions back, and is refused if a file changed again since. **Code** (toolbar toggle) is a read-only file tree with server-side highlighting (`/api/.../visual/file`, shiki). **Edit content** changes or deletes text in place; Publish matches each text to its source (`src/lib/textedit.ts`) and commits. The preview URL is the saved setting (admins, gear button), else the repo website, else `site` in astro.config. With none of these (e.g. a site just created from a template), the CMS clones the branch, installs dependencies and runs `astro dev` for it (`src/lib/devserver.ts`, under `PREVIEW_DIR`, default `~/.cache/gitupcms/previews`), pulling after each commit. That runs the repo's code on the CMS machine, so it is on under `astro dev` and otherwise only with `PREVIEW_RUNNER=1`. Limits: the live site changes only after it redeploys; text that appears in several files is skipped; fonts from other origins may not load in the preview.

## Comments plugin

Self-hosted comments for the Astro sites you manage (Admin → **Plugins** → Comments). Everything lives in this CMS's SQLite database: comments, commenters (name, email, picture), likes, bans and the moderation log. Nothing goes to a third party except the commenter's sign-in (Google or GitHub) and the emails you set up. Commenters' emails are never sent to the site; removed comments keep their place, not their words. Settings → Your data exports everything as JSON or deletes it all.

- **Install**: Comments → Install commits `src/components/GitupcmsComments.astro` (or opens a review). Put `<GitupcmsComments />` where comments go; each page gets a thread keyed by its path. Plain HTML: `<div data-gitupcms-comments data-site-key="…"></div><script async src="<BETTER_AUTH_URL>/comments/embed.js"></script>`. The embed renders in a shadow root, follows `html.dark` (or a forced theme), and works with Astro view transitions.
- **Commenter sign-in** is a second Better Auth instance (`src/lib/commentauth.ts`, tables `commenter*`, base path `/api/comments/auth`), separate from CMS users. Each site can add its own Google / GitHub OAuth app under Comments → Settings → Sign-in (stored encrypted; callback `<BETTER_AUTH_URL>/api/comments/auth/s/<site key>/callback/<provider>`, shown there). Otherwise the server's apps are used: set `COMMENTS_GOOGLE_CLIENT_ID` / `COMMENTS_GOOGLE_CLIENT_SECRET` (falls back to `GOOGLE_CLIENT_*`; callback `<BETTER_AUTH_URL>/api/comments/auth/callback/google`) and/or `COMMENTS_GITHUB_CLIENT_ID` / `COMMENTS_GITHUB_CLIENT_SECRET` (a second GitHub OAuth app, callback `<BETTER_AUTH_URL>/api/comments/auth/callback/github`). A popup signs in and posts the session token back to the page origin the visitor chose; the embed sends it as `Authorization: Bearer`.
- **Where comments may come from**: Settings → General (site domain + allowed origins, `*.example.com` wildcards). Every write checks the page origin; posts are rate limited per IP (in memory).
- **Moderation** (editors and up): overview with 30-day activity, comments by page and status with bulk approve/spam/remove, edit and history; users with ban, remove-all and email mute. Settings, email, install, export and delete-all are for admins.
- **Email**: new comments to the address you set, replies and @mentions to their authors, likes up to a limit; each email has an unsubscribe link (`/comments/notifications`). It goes through the site's SMTP server (Settings → Email, password encrypted) or this CMS's email (`SMTP_URL`, else the server log).
- Code: everything lives in `src/plugins/comments/` (see its README): an Astro integration (`index.ts`, registered in `astro.config.mjs`) that adds the pages and API routes, plus `lib/` (service, rules, mail, schema; tested in `lib/comments.test.ts`), `components/` (admin islands) and `widget/` (the embed, built by `pnpm build:widget` into `embed.js`; `pnpm build` runs it first).

## Not yet ported from Pages CMS

- Images and tables inside the visual (Lexical) body editor: bodies it would rewrite open in Source (CodeMirror) mode
- Folder navigation in collections (entries are shown flat with their sub-path), rename
- Billing
- New site data with a `part` of a YAML/TOML file (give the list its own file instead); schemas with variables, spreads or custom parsers can be edited in entries but not rewritten in Configure site
- Media tags and image size variants (Thumbnail / Medium / Large): Astro builds sizes at build time, so the library only shows the original
- GitHub App installations and webhooks
- Cache admin page, branch switcher

## Admin panel languages

The panel speaks 7 languages: English (default), German, French, Spanish, Portuguese, Italian, Turkish. **Anything added to the panel must be written in all 7.**
- Strings live in `src/lib/i18n/<lang>.ts`; `en.ts` is the source and the other six are typed against it, so a missing key fails `astro check`.
- In `.astro` files: `const { t } = Astro.locals;` then `t("nav.pages")`. The language comes from the `lang` cookie (set by the header's language menu), English when unset.
- Not translated: names that come from a site's own repo (collections, files), brand names, and the React components not moved over yet (see `DENENMEDI.md`).
