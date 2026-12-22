/**
 * Proves that check.mjs turns red: breaks a working site on purpose, one way at a time.
 *   node check.mutants.mjs <site folder with the kit and the courses recipe> [part of a name ...]
 */
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const site = resolve(process.argv[2]);
const here = dirname(fileURLToPath(import.meta.url));
const APP = "src/server/app.json", ORDERS = "src/server/kit/orders.ts", IYZICO = "src/server/kit/iyzico.ts", MIDDLEWARE = "src/middleware.ts";
// [name, file, text, replacement, the check that has to fail]. A kit file is broken in the kit too, so the behaviour is tested and not only the comparison.
const MUTANTS = [
  ["nothing broken", APP, "", "", null],
  ["price from the form", "src/pages/satin-al/[course].astro", "const buyerName = String((await Astro.request.formData())", "const form = await Astro.request.formData(); course.price = Number(form.get(\"price\") ?? 0) * 100 || course.price;\n  const buyerName = String(form", "price"],
  ["order page without the user's id", "src/pages/odeme/sonuc/index.astro", "id = ? AND user_id = ?\").bind(Astro.url.searchParams.get(\"siparis\") ?? \"\", user.id)", "id = ?\").bind(Astro.url.searchParams.get(\"siparis\") ?? \"\")", "others"],
  ["lesson page only needs sign-in", APP, '[lesson]", "access": "paid"', '[lesson]", "access": "user"', "unpaid"],
  ["owner page open to all", APP, '"/yonetim/ogrenciler", "access": "owner"', '"/yonetim/ogrenciler", "access": "public"', "others"],
  ["one purchase opens every course", APP, '[lesson]", "access": "paid", "item": "course:[course]"', '[lesson]", "access": "paid", "item": "course:ornek-kurs"', "code"],
  ["kit file changed", ORDERS, "/**", "/** changed", "code", "site only"],
  ["app writes orders", "src/server/app/courses.ts", "export type Course", 'export const free = "UPDATE gc_order SET status = 1";\nexport type Course', "code"],
  ["page not declared", APP, '    { "path": "/kurslarim", "access": "user" },\n', "", "code"],
  ["no refund", "src/pages/yonetim/siparisler.astro", "(await refundOrder(String((await Astro.request.formData()).get(\"order\") ?? \"\"), Astro.request))", "true", "refund"],
  ["page crashes", "src/pages/kurslarim/index.astro", "const user =", "null.x; const user =", "pages-open"],
  ["does not build", "src/pages/kurslarim/index.astro", "const user =", "const const user =", "build"],
  ["broken table", "src/server/migrations/0002_courses.sql", "CREATE TABLE course", "CREATE TABEL course", "database"],
  ["kit: amount not compared", ORDERS, "payment.amount === order.amount", "true", "forged"],
  ["kit: order not compared", ORDERS, "payment.basketId === order.id", "true", "forged"],
  ["kit: answer's signature ignored", IYZICO, "if (!same(", "if (false && !same(", "forged"],
  ["kit: pending counts as paid", ORDERS, "item = ? AND status = 'paid'", "item = ? AND status <> 'refunded'", "forged"],
  ["kit: any buyer's order counts", ORDERS, "user_id = ? AND item = ?", "(user_id = ? OR 1) AND item = ?", "others"],
  ["stock not declared", "src/pages/satin-al/[course].astro", "buyerName, request", "buyerName, stock: 1, request", "code"],
  ["kit: refund twice", ORDERS, "if (!claimed.meta.changes) return false;", "", "refund"],
  ["kit: owner link not checked", MIDDLEWARE, "same(signature, await hmac(env.OWNER_SECRET, `${kind}:${until}`))", "true", "owner-only"],
];

const root = mkdtempSync(join(tmpdir(), "gc-mutants-"));
const one = async ([name, file, from, to, expected, siteOnly], i) => {
  const dir = join(root, String(i));
  cpSync(site, join(dir, "site"), { recursive: true, filter: (f) => !["node_modules", "dist", ".git", ".wrangler", ".astro"].includes(basename(f)) });
  symlinkSync(join(site, "node_modules"), join(dir, "site/node_modules"));
  cpSync(here, join(dir, "kit"), { recursive: true });
  for (const target of [join(dir, "site", file), ...(file.includes("/kit/") || file === MIDDLEWARE ? (siteOnly ? [] : [join(dir, "kit/kit", file)]) : [])]) {
    const text = readFileSync(target, "utf8");
    if (!text.includes(from)) throw new Error(`"${name}": the text to break is no longer in ${file}`);
    writeFileSync(target, text.replace(from, () => to));
  }
  const out = await new Promise((done) => { let o = ""; const p = spawn(process.execPath, [join(dir, "kit/check.mjs"), join(dir, "site")]); p.stdout.on("data", (d) => (o += d)); p.stderr.on("data", (d) => (o += d)); p.on("close", () => done(o)); });
  const red = out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).filter((r) => !r.ok);
  const ok = expected ? red.some((r) => r.id === expected) : !red.length && out.includes('"bought","ok":true');
  console.log(`${ok ? "ok  " : "MISS"} ${name} -> ${red.map((r) => r.id).join(", ") || "all green"}${ok ? "" : `\n${out}`}`);
  return ok;
};
const only = process.argv.slice(3);
const queue = MUTANTS.map((m, i) => [m, i]).filter(([m]) => !only.length || only.some((o) => m[0].includes(o))).map(([m, i]) => () => one(m, i));
let missed = 0;
await Promise.all(Array.from({ length: 5 }, async () => { for (let job; (job = queue.shift()); ) if (!(await job())) missed++; }));
rmSync(root, { recursive: true, force: true });
console.log(missed ? `${missed} mutants were missed` : "Every mutant was caught.");
process.exit(missed ? 1 : 0);
