import { test } from "node:test";
import assert from "node:assert/strict";
import { playerUrl, stillEmbed, youtubeId } from "./embeds.ts";

test("a YouTube id is read from every kind of address", () => {
  for (const a of ["https://www.youtube.com/shorts/YVHYtapoxe8", "https://youtu.be/YVHYtapoxe8?si=x", "https://m.youtube.com/watch?v=YVHYtapoxe8&t=3", "https://www.youtube-nocookie.com/embed/YVHYtapoxe8?rel=0"]) assert.equal(youtubeId(a), "YVHYtapoxe8", a);
  for (const a of ["https://youtube.com", "https://youtube.com/@kanal", "https://evil.com/embed/YVHYtapoxe8", 'https://youtu.be/"><img>', ""]) assert.equal(youtubeId(a), null, a);
});

test("a video starts when its player opens, a map is opened as it is", () => {
  assert.equal(playerUrl("https://www.youtube.com/embed/YVHYtapoxe8?rel=0"), "https://www.youtube.com/embed/YVHYtapoxe8?rel=0&autoplay=1");
  assert.equal(playerUrl("https://www.google.com/maps/embed?pb=1"), "https://www.google.com/maps/embed?pb=1");
});

test("other sites' frames get a picture, the site's own and broken ones stay", () => {
  assert.match(stillEmbed("https://www.youtube.com/embed/YVHYtapoxe8", "a.com", "Plays <live>")!, /Plays &#60;live&#62;[\s\S]*vi\/YVHYtapoxe8\/hqdefault/);
  assert.match(stillEmbed("https://www.google.com/maps/embed?pb=1", "a.com", "x")!, /google\.com/);
  for (const s of ["https://a.com/x", "about:blank", ""]) assert.equal(stillEmbed(s, "a.com", "x"), null, s);
});
