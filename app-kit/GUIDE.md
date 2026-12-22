# Building an app into this Astro site

The site is static, plus server pages on the owner's Cloudflare account: a Worker, a D1 (SQLite) database and private R2 file storage. You write the app: any pages, tables, rules and owner screens the request needs. The kit below is given; you use it and never edit or re-create its files.

## Files you write
- `src/pages/**`: a server page or endpoint starts with `export const prerender = false;`. Pages that need no visitor data stay static.
- `src/server/app/**`: shared server code. `src/server/app.json`: the app's routes, owner menu and test data.
- `src/server/migrations/0002_name.sql`, `0003_…`: tables, one file per change. Never edit a migration that is already in the repository; add the next number. `src/server/seed.sql`: sample data for the preview and tests only (never on the live site); the tests need at least one sellable item in it.
- The site's own files: always link the new public page from the site's menu (its menu file, in every language the site has).

## src/server/app.json
```json
{
  "routes": [
    { "path": "/kurslar/[course]", "access": "public" },
    { "path": "/kurslarim", "access": "user" },
    { "path": "/kurslarim/[course]", "access": "paid", "item": "course:[course]", "denied": "/kurslar/[course]/" },
    { "path": "/yonetim/siparisler", "access": "owner" }
  ],
  "panel": [{ "path": "/yonetim/siparisler/", "label": "Siparişler", "icon": "receipt" }],
  "test": {
    "params": { "course": "ornek-kurs" },
    "sell": [{ "path": "/satin-al/[course]", "item": "course:[course]", "price": "SELECT price FROM course WHERE slug = '[course]'" }]
  }
}
```
- When something is sold with `stock`, its "sell" entry also has `"stock": 1` and `"values": [...]`: eight more values of the path's one `[param]` that can be bought (from seed.sql, dates in the year 2099), because every test purchase uses one up.
- Every server page is listed with its file path (no `/index`, no trailing slash, `[param]` as in the file name). The kit's middleware enforces "access" before the page runs; an unlisted server page answers 404. public = anyone, user = signed in, paid = signed in and bought "item", owner = the site's owner through the Gitupcms panel.
- "item" is a key you choose for what is bought; it must contain the address part that tells items apart. "denied": where someone who has not bought it is sent.
- "panel": owner pages shown in the Gitupcms sidebar. "test.params": a value for every `[param]`, present in seed.sql. "test.sell": every page whose POST form starts a payment, and SQL that returns the price in kuruş.

## The kit
- `import { db, files, env } from "@/server/kit/env"`: D1 (`await db.prepare("… WHERE id = ?").bind(id).first<Row>()`, `.all<Row>()` → `.results`, `.run()` → `.meta.changes`, `db.batch([...])`) and R2 (`files?.get/put/delete`; `files` is undefined when R2 is off). Always bind values, never build SQL from strings.
- `Astro.locals.user` (`{ id, email, name } | null`, type `User` from "@/server/kit/auth") is set on public, user and paid pages; cast: `(Astro.locals as unknown as { user: User }).user`.
- Sign-in is by e-mail link. If any route is "user" or "paid" you write `/giris/` (public): a POST form with an `email` field that calls `sendSignInLink(Astro.request, email, next)` from "@/server/kit/auth" (returns "sent", "wait" or "failed"), with `next = localPath(Astro.url.searchParams.get("sonra"), "/")`. Sign out: a POST endpoint calling `auth(url.origin).api.signOut(...)`. Never write your own passwords, sessions or tokens.
- Payments, from "@/server/kit/orders": `checkout({ user, item, title, amount, buyerName, request, stock? })` returns iyzico's address to redirect to (303). `amount` is a whole number of kuruş read from the database, never from the form. `hasPaid(userId, item)`, `grant(userId, item, title)`, `refundOrder(orderId, request)`. For limited things (an appointment, seats, a single piece) pass `stock` (1 for an appointment): it then returns null when all are taken, a started payment holds one for 30 minutes, and nobody can buy the last one twice; `takenItems("slot:")` gives the set of item keys that are full now. Do not build your own holds. Table `gc_order` (id, user_id, item, title, amount, status pending|paid|failed|refunded, provider iyzico|manual, created_at, paid_at) and `"user"` (id, email, name) may be read and joined, never written.
- If you sell something, you also write `/odeme/sonuc` (access user): shows the order `?siparis=<id>`, looked up with id AND the signed-in user's id. `/odeme/donus` and `/api/…` belong to the kit.
- `sendMail(to, subject, text)` from "@/server/kit/mail".

## Rules
- Everything you import exists in the kit, in the site or in your own edits. There is no ready owner layout: write `src/server/app/Panel.astro` (imports "@/styles/globals.css", links the pages of app.json's "panel").
- Content that is paid for or private lives in the database or R2, never in files of the repository (it is often public) and never in a static page.
- Anything one person owns is read and changed with `AND user_id = ?`.
- Limited things that are free of charge (a free appointment) are taken with one conditional statement (a UNIQUE column with INSERT OR IGNORE, or UPDATE … WHERE left > 0) and `meta.changes` is checked; never read first and then write.
- Forms are plain HTML `<form method="post">` handled in the page's frontmatter, answered with a 303 redirect or a message. Validate every field and limit its length. No client-side JavaScript, no new packages, no outside services.
- Server pages use the site's own Layout, components, Tailwind classes and language, so they look like the rest of the site. Owner pages use a plain layout without the site's header.
- An owner page for orders has a POST form per paid order with the order's id in a hidden field, calling refundOrder.
- Use "@/…" imports.

## The tests you can't see or change
Before the app can be published the real build is run with a fresh database, a test payment page and test mail, and checked: every page opens for whom it should and nobody else; a changed price in the form has no effect; unpaid, refused, too-small and forged payments open nothing; a paid order opens what was bought, for the buyer only; owner pages list the buyer; a refund happens once and closes access; members' data does not show to others. When a check fails you get its message: fix the cause.
