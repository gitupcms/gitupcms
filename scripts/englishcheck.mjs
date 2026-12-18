#!/usr/bin/env node
// Lists visible text and labels in a built language folder that still look English.
// Usage: node scripts/englishcheck.mjs <dist>/<lang>   e.g. apps/repair-services-starter/dist/tr
// Proper names ("Elephant and Castle") show up too; read the list, do not chase a zero.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
if (!root) {
  console.error("usage: node scripts/englishcheck.mjs <dist>/<lang>");
  process.exit(2);
}
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith(".html") ? [p] : [];
});
const english = /(^| )(Home|Services|Repairs|All|Previous|Next|Something|Read|View|Call|Book|Open|Close|Back|Phone|Email|Name|Message|Send|Submit|the|and|with|our|your|you|we|are|is|of|to|in|out)( |$)/;
const seen = new Map();
for (const file of walk(root)) {
  const html = readFileSync(file, "utf8").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, "");
  const texts = [
    ...[...html.matchAll(/>([^<>]{3,})</g)].map((m) => m[1].trim()),
    ...[...html.matchAll(/(?:aria-label|placeholder|alt|title)="([^"]{3,})"/g)].map((m) => m[1]),
  ];
  for (const text of texts) if (english.test(text) && !seen.has(text)) seen.set(text, file.slice(root.length));
}
for (const [text, file] of seen) console.log(`${JSON.stringify(text).slice(0, 110)}  ${file}`);
console.log(`english-looking: ${seen.size}`);
