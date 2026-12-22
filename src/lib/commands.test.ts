import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMMANDS, matchCommands, parseCommand } from "./commands.ts";
import { logText, parseReads, parseStep } from "./commandstep.ts";
import en from "./i18n/en.ts";

test("a command is a known name after the slash; anything else is normal text", () => {
  assert.equal(parseCommand("/PageSpeed on desktop")?.command.id, "pagespeed");
  assert.equal(parseCommand("/new-post\nabout tyres")?.rest, "about tyres");
  assert.equal(parseCommand("/about page is wrong"), null);
  assert.equal(parseCommand("see /pagespeed"), null);
  assert.equal(parseCommand("/redirect", COMMANDS.filter((c) => !c.admin)), null);
});

test("every command has a text and its own name", () => {
  assert.equal(new Set(COMMANDS.map((c) => c.id)).size, COMMANDS.length);
  for (const c of COMMANDS) assert.ok(en[`cmd.${c.id}` as keyof typeof en], c.id);
});

test("operations a command's goal names exist", () => {
  const ops = readFileSync(new URL("./adminops.ts", import.meta.url), "utf8");
  for (const c of COMMANDS) if (c.kind === "agent") for (const [op] of c.goal.matchAll(/\b[a-z]+\.[a-z]+\b/gi)) assert.ok(ops.includes(`"${op}"`), `${c.id}: ${op}`);
});

test("the list shows names that start with what is typed first, and closes at a space", () => {
  const about = (id: string) => (id === "links" ? "Fix broken links" : "");
  assert.equal(matchCommands("/", COMMANDS, about).length, COMMANDS.length);
  assert.equal(matchCommands("/new", COMMANDS, about)[0].id, "new-post");
  assert.deepEqual(matchCommands("/broken", COMMANDS, about).map((c) => c.id), ["links"]);
  assert.deepEqual(matchCommands("/new-post ", COMMANDS, about), []);
});

const ops = new Map([["entries.delete", true], ["redirects.save", false]]);
test("a step: unknown operations are dropped, a question comes before changes", () => {
  const call = { op: "entries.delete", input: { path: "a.md" }, title: "Delete a" };
  assert.deepEqual(parseStep({ say: "ok", do: [call, { op: "secrets.read" }] }, ops, []), { say: "ok", calls: [{ ...call, final: true }] });
  const asked = parseStep({ ask: [{ question: "Which?", options: ["A", { label: "B" }] }], do: [call] }, ops, [])!;
  assert.equal(asked.ask?.length, 1);
  assert.equal(asked.calls, undefined);
  assert.equal(parseStep({ do: [{ op: "nope" }] }, ops, []), null);
  assert.equal(parseStep("text", ops, []), null);
});

test("a step: only a path of this site and a known screen are opened", () => {
  assert.equal(parseStep({ edit: "Write it", page: "//evil.com" }, ops, [])?.page, undefined);
  assert.equal(parseStep({ edit: "Write it", page: "/blog/a" }, ops, [])?.page, "/blog/a");
  assert.equal(parseStep({ open: "https://evil.com" }, ops, ["menus"]), null);
  assert.equal(parseStep({ open: "menus" }, ops, ["menus"])?.open, "menus");
});

test("reads and the log survive junk, and a long log loses its oldest results, never what was said", () => {
  assert.deepEqual(parseReads({ read: [{ op: "x", input: [1] }, null] }), [{ op: "x", input: {} }, { op: "", input: {} }]);
  assert.equal(logText(null), "");
  const log = [{ role: "user", text: "my wish" }, { role: "result", text: "old old old" }, { role: "result", text: "new" }];
  assert.equal(logText(log, 30), "Owner: my wish\n\nResult: new");
});
