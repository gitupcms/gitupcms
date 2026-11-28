import { test } from "node:test";
import assert from "node:assert/strict";

const { placeRepoName, placeSettings, whatsappNumber } = await import("./place.ts");

test("phone numbers become WhatsApp numbers with the country code", () => {
  assert.equal(whatsappNumber("(0216) 330 09 99", "TR"), "902163300999");
  assert.equal(whatsappNumber("+90 532 111 22 33", "tr"), "905321112233");
  assert.equal(whatsappNumber("(512) 555-0100", "US"), "15125550100");
  assert.equal(whatsappNumber("030 123456", "xx"), "030123456");
});

test("a place becomes a repo name and template settings", () => {
  assert.equal(placeRepoName("Kadıköy Dayıoğlu Diş Polikliniği / Tandarts"), "kadikoy-dayioglu-dis-poliklinigi-tandarts");
  assert.equal(placeRepoName("!!!"), "site");
  const s = placeSettings({ id: "1", title: "Diş Kliniği", category: "", address: "Moda Cd. 1", phone: "0216 330 09 99", website: "", rating: "4.75", reviews: "", reviewsLink: "https://g/r", link: "", emails: "", userReviews: [] }, "TR");
  assert.deepEqual(s, { brand: "Diş Kliniği", phone: "0216 330 09 99", whatsapp: "902163300999", email: "", address: "Moda Cd. 1", googleReviewsUrl: "https://g/r", googleRating: "4.8" });
});
