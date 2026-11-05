import test from "node:test";
import assert from "node:assert/strict";
import { canEditVisually, roundTrip } from "./markdown.ts";

test("visual editor keeps common markdown unchanged", () => {
  const md = "Intro **bold**, _italic_ and [a link](https://x.com).\n\n## Heading\n\n- one\n- two\n\n> quote\n\n![alt](/images/x.png)";
  assert.equal(canEditVisually(md), true);
  assert.match(roundTrip("## Title"), /^## Title$/);
});

test("bodies the visual editor would rewrite open in source", () => {
  assert.equal(canEditVisually("range 1 ~ 5"), false); // exported as `\~`
  assert.equal(canEditVisually("1. step\n\n   ```bash\n   pnpm i\n   ```"), false); // code loses its list indent
});
