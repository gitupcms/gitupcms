import { strict as assert } from "node:assert";
import { test } from "node:test";
import { nameOf } from "./maps.ts";

test("the business name comes from a Maps place URL or a share link's search page", () => {
  assert.deepEqual(nameOf(new URL("https://www.google.com/maps/place/%C3%96zgen+M%C3%BChendislik-DemirD%C3%B6k%C3%BCm/@40.2306886,27.2402035,17z/data=!3m1")), {
    name: "Özgen Mühendislik-DemirDöküm", lat: "40.2306886", lon: "27.2402035", lang: undefined, kgmid: undefined,
  });
  assert.equal(nameOf(new URL("https://www.google.com/maps/place/X/@1.5,2.5,17z/data=!4m6!16s%2Fg%2F113kbp7nn?hl=tr"))?.kgmid, "/g/113kbp7nn");
  assert.equal(nameOf(new URL("https://www.google.com/search?kgmid=/g/113kbp7nn&q=A"))?.kgmid, "/g/113kbp7nn");
  assert.equal(nameOf(new URL("https://www.google.com/search?kgmid=/g/113kbp7nn&q=%C3%96zgen+M%C3%BChendislik&shem=x"))?.name, "Özgen Mühendislik");
  assert.equal(nameOf(new URL("https://www.google.com/share.google?q=gJ4YnQb1LkM2WoMmF")), null);
  assert.equal(nameOf(new URL("https://www.google.com/maps/place/40.23,27.24/@40.23,27.24,17z")), null);
});
