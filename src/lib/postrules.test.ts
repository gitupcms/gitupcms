import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isPostFile, postSkills } from "./seo/skills.ts";

test("only Turkish posts get the humanizer", () => {
  assert.deepEqual(postSkills("tr"), ["blog", "turkce-humanizer"]);
  assert.deepEqual(postSkills("tr-TR"), ["blog", "turkce-humanizer"]);
  assert.deepEqual(postSkills("en"), ["blog"]);
  assert.ok(isPostFile("src/content/posts/tr/a.md"));
  assert.ok(!isPostFile("src/content/services/tr/a.md"));
});

test("a new site's posts are written by the rules, in a call of their own; a bad post answer leaves the services", async () => {
  const systems: string[] = [];
  const users: string[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    const text = (m: any) => (typeof m.content === "string" ? m.content : m.content.map((c: any) => c.text ?? "").join(""));
    const system = text(body.messages.find((m: any) => m.role === "system"));
    systems.push(system);
    users.push(text(body.messages.at(-1)));
    const files = JSON.parse(text(body.messages.at(-1)).split("Files:\n")[1].split("\n\nThe same posts")[0]);
    const content = system.includes("RULES-tr") ? "not json" : JSON.stringify(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, `${v}\nREWRITTEN`])));
    if (body.stream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
    } else res.setHeader("Content-Type", "application/json"), res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const dir = mkdtempSync(join(tmpdir(), "postrules-"));
  const old = { base: process.env.AI_BASE_URL, key: process.env.AI_API_KEY };
  process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as any).port}`;
  process.env.AI_API_KEY = "test";
  try {
    const { adaptToBusiness } = await import("./sitecopy.ts");
    const file = (kind: string, lang: string) => join(dir, "src/content", kind, lang, "a.md");
    for (const kind of ["services", "posts"])
      for (const lang of ["en", "tr"]) mkdirSync(join(file(kind, lang), ".."), { recursive: true }), writeFileSync(file(kind, lang), `---\ntitle: "${kind}"\n---\n\nText\n`);
    const progress: number[][] = [];
    const notes = await adaptToBusiness(dir, ["en", "tr"], { name: "K", category: "Carpets", address: "", rating: "", reviews: "", userReviews: [] }, undefined, (d, t) => progress.push([d, t]), { postRules: (lang) => `RULES-${lang}` });
    assert.match(readFileSync(file("posts", "en"), "utf8"), /REWRITTEN/);
    assert.match(readFileSync(file("services", "tr"), "utf8"), /REWRITTEN/);
    assert.doesNotMatch(readFileSync(file("posts", "tr"), "utf8"), /REWRITTEN/);
    assert.equal(notes.length, 1);
    assert.match(notes[0], /^blog posts \(tr\)/);
    assert.equal(systems.filter((s) => s.includes("RULES-en")).length, 1);
    // The Turkish post is asked for as the translation of the English one, already rewritten.
    assert.match(users[systems.findIndex((s) => s.includes("RULES-tr"))], /The same posts in English[\s\S]*REWRITTEN/);
    assert.equal(systems.filter((s) => !s.includes("RULES-")).length, 2);
    assert.deepEqual(progress.at(-1), [4, 4]);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
    for (const [k, v] of [["AI_BASE_URL", old.base], ["AI_API_KEY", old.key]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
});
