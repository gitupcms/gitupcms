import { expect, test } from "@playwright/test";
import { site } from "./site";

// Nothing is rewritten: the API is only sent invalid input, so no branch or pull request is made.
const api = `/api${site}/rewrite`;

test("rewrite API rejects a business without a name or field, and unknown jobs", async ({ request }) => {
  expect((await request.post(api, { data: {} })).status()).toBe(400);
  expect((await request.post(api, { data: { business: { name: "E2E" } } })).status()).toBe(400);
  expect((await request.get(`${api}?job=nope`)).status()).toBe(404);
});

test("rewrite API needs a signed-in admin", async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const res = await anonymous.post(api, { data: { business: { name: "E2E", field: "Test" } } });
  expect(res.status()).toBe(401);
  await anonymous.dispose();
});
