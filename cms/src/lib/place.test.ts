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

test("a typed-in business becomes a Place the Maps path takes", async () => {
  const { manualPlace, guessField } = await import("./place.ts");
  assert.equal(manualPlace({ name: "Soğuk Servis" }), null);
  assert.equal(manualPlace({ name: " ", field: "Buzdolabı tamiri" }), null);
  const p = manualPlace({ name: " Soğuk Servis ", field: "Buzdolabı tamiri", services: "Gaz dolumu\nKompresör değişimi, ", phone: "0532 111 22 33", email: "a@b.co", country: "TR" })!;
  assert.deepEqual([p.title, p.category, p.categories, p.services, p.country, p.manual, p.rating, p.userReviews], ["Soğuk Servis", "Buzdolabı tamiri", ["Buzdolabı tamiri"], ["Gaz dolumu", "Kompresör değişimi"], "tr", true, "", []]);
  assert.deepEqual(placeSettings(p, p.country!), { brand: "Soğuk Servis", phone: "0532 111 22 33", whatsapp: "905321112233", email: "a@b.co" });
  assert.deepEqual(manualPlace({ name: "X", services: ["Repair", " "] })?.services, ["Repair"]);
  assert.equal(guessField("buzdolabı tamirci web sitesi oluştur"), "buzdolabı tamirci");
  assert.equal(guessField("Create a website for my bakery!"), "bakery");
  assert.equal(guessField("https://maps.app.goo.gl/abc"), "");
});
