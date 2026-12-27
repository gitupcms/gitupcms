import { expect, test, type Page } from "@playwright/test";
import { addDays, addMonths, today } from "../../src/lib/taskboard";
import { setPublishing, signIn } from "./session";

const site = "/e2e/site/main";
const column = (page: Page, stage: string) => page.locator(`[data-stage="${stage}"]`);
const card = (page: Page, title: string) => page.locator("[data-task]", { hasText: title });
const day = (page: Page, d: string) => page.locator(`[data-day="${d}"]`);
const add = async (page: Page, body: Record<string, unknown>) => {
  const res = await page.request.post(`/api${site}/tasks`, { data: { action: "add", ...body } });
  expect(res.status()).toBe(200);
  return (await res.json()).data.n as number;
};
const tasks = async (page: Page) => (await (await page.request.post(`/api${site}/tasks`, { data: { action: "list" } })).json()).data.tasks as Record<string, unknown>[];
const saved = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/tasks") && r.request().method() === "POST");
/** Picks an option of the kit's Select. */
const pick = async (page: Page, name: string, option: string) => {
  await page.getByRole("combobox", { name, exact: true }).last().click();
  await page.getByRole("option", { name: option, exact: true }).click();
};
// The 15th: a week from it stays in the month shown.
const mid = `${today().slice(0, 7)}-15`;

test.beforeEach(async ({ context, page }) => {
  await signIn(context);
  for (const { n } of await tasks(page)) await page.request.post(`/api${site}/tasks`, { data: { action: "delete", n } });
});

test("a task is added, edited and deleted from the board", async ({ page }) => {
  await page.goto(`${site}/tasks`);
  await expect(page.getByRole("link", { name: "Content tasks" })).toHaveAttribute("aria-current", "page");
  await expect(column(page, "ideas")).toContainText("No ideas yet");
  await page.getByRole("button", { name: "New task", exact: true }).last().click();
  const dialog = page.locator("[data-slot=dialog-content][data-open]");
  await dialog.getByLabel("Title").fill("Metal roof guide");
  await dialog.getByLabel("Notes").fill("Costs per m²");
  // The date is picked from the kit's popover: by click, and by keyboard.
  const when = dialog.getByRole("button", { name: "Planned date" });
  await when.click();
  await page.locator(`[data-date="${addDays(mid, 1)}"]`).click();
  await when.click();
  await page.locator(`[data-date="${addDays(mid, 1)}"]`).press("ArrowLeft");
  await expect(page.locator(`[data-date="${mid}"]`)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-date]").first()).toBeHidden();
  await when.click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-date]").first()).toBeHidden();
  await expect(dialog.getByLabel("Title")).toHaveValue("Metal roof guide");
  await dialog.getByRole("combobox", { name: "Author" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option").first()).toBeHidden();
  await expect(dialog.getByLabel("Title")).toHaveValue("Metal roof guide");
  await pick(page, "Author", "Olga Owner (you)");
  await pick(page, "Collection", "Blog");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(column(page, "ideas").locator("[data-task]")).toHaveCount(1);
  await expect(card(page, "Metal roof guide")).toContainText("Olga Owner");
  expect((await tasks(page))[0].planned).toBe(mid);
  await page.reload();
  await card(page, "Metal roof guide").press("Enter");
  await expect(dialog.getByLabel("Notes")).toHaveValue("Costs per m²");
  await dialog.getByLabel("Title").fill("Roof guide 2");
  await pick(page, "Stage", "Review");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(column(page, "review").locator("[data-task]")).toContainText("Roof guide 2");
  page.on("dialog", (d) => d.accept());
  await card(page, "Roof guide 2").click();
  await dialog.getByRole("button", { name: "Delete task" }).click();
  await expect(page.locator("[data-task]")).toHaveCount(0);
  expect(await tasks(page)).toEqual([]);
});

test("a press outside closes the task window, but asks when something was typed", async ({ page }) => {
  await page.goto(`${site}/tasks`);
  const dialog = page.locator("[data-slot=dialog-content][data-open]");
  const outside = () => page.mouse.click(20, 500);
  const open = () => page.getByRole("button", { name: "New task", exact: true }).last().click();
  const asked: string[] = [];
  let answer = false;
  page.on("dialog", (d) => (asked.push(d.message()), answer ? d.accept() : d.dismiss()));
  await open();
  // An open list or calendar takes the first press.
  for (const [role, name, part] of [["button", "Planned date", "popover"], ["combobox", "Author", "select"]] as const) {
    await dialog.getByRole(role, { name }).click();
    await expect(page.locator(`[data-slot=${part}-content][data-open]`)).toBeVisible();
    await outside();
    await expect(page.locator(`[data-slot=${part}-content][data-open]`)).toHaveCount(0);
    await expect(dialog).toBeVisible();
  }
  await outside();
  await expect(dialog).toHaveCount(0);
  await open();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(asked).toEqual([]);
  await open();
  await dialog.getByLabel("Title").fill("Half a title");
  await outside();
  await expect(dialog.getByLabel("Title")).toHaveValue("Half a title");
  answer = true;
  await outside();
  await expect(dialog).toHaveCount(0);
  expect(asked).toHaveLength(2);
});

test("cards are dragged between stages, closed ones too, and stay there", async ({ page }) => {
  await add(page, { title: "Gutter guide" });
  await add(page, { title: "Storm list" });
  await page.goto(`${site}/tasks`);
  for (const [title, stage] of [["Gutter guide", "draft"], ["Gutter guide", "published"], ["Storm list", "closed"]]) {
    const done = saved(page);
    await card(page, title).dragTo(column(page, stage));
    expect((await done).status()).toBe(200);
  }
  await expect(column(page, "published").locator("[data-task]")).toContainText("Gutter guide");
  await expect(column(page, "closed")).toContainText("1");
  await page.reload();
  await expect(column(page, "published").locator("[data-task]")).toContainText("Gutter guide");
  await column(page, "closed").click();
  await expect(column(page, "closed").locator("[data-task]")).toContainText("Storm list");
});

test("a move that isn't saved goes back and says why", async ({ page }) => {
  await add(page, { title: "Gutter guide" });
  await page.goto(`${site}/tasks`);
  await page.route("**/tasks", async (route) => (route.request().postDataJSON()?.action === "update" ? route.fulfill({ status: 500, json: { error: "Nope" } }) : route.continue()));
  await card(page, "Gutter guide").dragTo(column(page, "review"));
  await expect(page.getByRole("alert")).toContainText("Nope");
  await expect(column(page, "ideas").locator("[data-task]")).toHaveCount(1);
});

test("in the calendar a card is dragged onto a day, to another and back to unplanned", async ({ page }) => {
  await add(page, { title: "Metal roof" });
  await page.goto(`${site}/tasks`);
  await page.getByRole("button", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/view=calendar/);
  await expect(day(page, "none").locator("[data-task]")).toHaveCount(1);
  for (const to of [mid, addDays(mid, 7), "none"]) {
    const done = saved(page);
    await card(page, "Metal roof").dragTo(day(page, to));
    expect((await done).status()).toBe(200);
    await expect(day(page, to).locator("[data-task]")).toHaveCount(1);
    expect((await tasks(page))[0].planned).toBe(to === "none" ? null : to);
  }
  // A day's own button starts a task on it.
  await day(page, mid).hover();
  await day(page, mid).getByRole("button", { name: /^New task on/ }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Planned date/ })).toHaveText(new RegExp(`\\b15\\b.*${mid.slice(0, 4)}`));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Moving on a month and a week, and back to today.
  await page.getByRole("button", { name: "Later" }).click();
  await expect(day(page, addMonths(mid, 1))).toBeVisible();
  await page.getByRole("button", { name: "Today" }).click();
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator("[data-day]:not([data-day=none])")).toHaveCount(7);
  await expect(day(page, today())).toBeVisible();
});

test("filters narrow the board", async ({ page }) => {
  await add(page, { title: "Late one", planned: addDays(today(), -30) });
  await add(page, { title: "Blog one", collection: "blog", assignee: "owner" });
  await page.goto(`${site}/tasks`);
  await expect(page.locator("[data-task]")).toHaveCount(2);
  await pick(page, "Planned date", "Late");
  await expect(page.locator("[data-task]")).toHaveText(/Late one/);
  await pick(page, "Planned date", "Planned date");
  await pick(page, "Collection", "Blog");
  await expect(page.locator("[data-task]")).toHaveText(/Blog one/);
  await pick(page, "Author", "Nobody");
  await expect(page.locator("[data-task]")).toHaveCount(0);
});

test("a task's entry is written from it, and publishing the entry moves the task", async ({ page }) => {
  await add(page, { title: "Written from a task", collection: "blog" });
  await page.goto(`${site}/tasks`);
  await card(page, "Written from a task").click();
  await page.getByRole("button", { name: "Save and write" }).click();
  await expect(page).toHaveURL(/collection\/blog\/new\?task=1/);
  await page.locator("#field-draft, [id$=draft]").first().check();
  await page.getByRole("button", { name: /^(Save|Create|Publish)/ }).first().click();
  await expect(page).toHaveURL(/edit\/written-from-a-task\.md/);
  expect((await tasks(page))[0]).toMatchObject({ slug: "written-from-a-task.md", stage: "draft" });
  // Moving the card doesn't publish; the board says so.
  await page.goto(`${site}/tasks`);
  await card(page, "Written from a task").dragTo(column(page, "published"));
  await expect(page.getByRole("status")).toContainText("still a draft");
  await page.getByRole("status").getByRole("link").click();
  await expect(page).toHaveURL(/edit\/written-from-a-task\.md/);
  // Unpublished, published and deleted through the entry's own API.
  const props = await page.locator("astro-island[component-url*=EntryForm]").getAttribute("props");
  let sha = /"sha":\[0,"(\w{40})"\]/.exec(props!)![1];
  const entry = { collection: "blog", slug: "written-from-a-task.md" };
  for (const [draft, stage] of [[true, "draft"], [false, "published"]] as const) {
    const res = await page.request.patch(`/api${site}/entries`, { data: { ...entry, sha, draft } });
    expect(res.status()).toBe(200);
    sha = (await res.json()).data.sha;
    expect((await tasks(page))[0].stage).toBe(stage);
  }
  expect((await page.request.delete(`/api${site}/entries`, { data: { ...entry, sha } })).status()).toBe(200);
  expect((await tasks(page))[0]).toMatchObject({ slug: null, stage: "ideas" });
});

test("bad values are refused; a viewer sees tasks but can't change them", async ({ page, context }) => {
  const n = await add(page, { title: "Only to read" });
  const status = async (data: unknown) => (await page.request.post(`/api${site}/tasks`, { data })).status();
  expect(await status({ action: "add", title: " " })).toBe(400);
  expect(await status({ action: "update", n, stage: "live" })).toBe(400);
  expect(await status({ action: "update", n, planned: "2026-02-30" })).toBe(400);
  expect(await status({ action: "update", n, assignee: "stranger" })).toBe(400);
  expect(await status({ action: "update", n, collection: "blog", slug: "missing.md" })).toBe(400);
  expect(await status({ action: "update", n: 999, stage: "draft" })).toBe(404);
  await context.clearCookies();
  await signIn(context, "viewer");
  expect(await status({ action: "update", n, stage: "draft" })).toBe(403);
  await page.goto(`${site}/tasks`);
  await expect(card(page, "Only to read")).toHaveAttribute("draggable", "false");
  await expect(page.getByRole("button", { name: /New task/ })).toHaveCount(0);
  await card(page, "Only to read").click();
  await expect(page.getByRole("dialog").getByLabel("Title")).toBeDisabled();
});

test("with review before publishing, a task waits in Review until its entry's review ends", async ({ page }) => {
  setPublishing("review");
  try {
    const n = await add(page, { title: "Reviewed", collection: "blog" });
    const task = async () => (await tasks(page))[0];
    const write = async (slug: string) => expect((await page.request.post(`/api${site}/entries`, { data: { collection: "blog", slug, data: { title: "Reviewed", draft: false }, task: n } })).status()).toBe(200);
    const end = async (action: string, slug: string) => expect((await page.request.post(`/api${site}/review`, { data: { action, collection: "blog", slug } })).status()).toBe(200);
    await write("discarded.md");
    expect(await task()).toMatchObject({ slug: "discarded.md", stage: "review" });
    // Its file isn't on the site yet; the task can still be edited.
    await page.goto(`${site}/tasks`);
    await card(page, "Reviewed").click();
    await page.getByRole("dialog").getByLabel("Title").fill("Reviewed twice");
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await task()).toMatchObject({ title: "Reviewed twice", slug: "discarded.md" });
    await end("discard", "discarded.md");
    expect(await task()).toMatchObject({ slug: null, stage: "ideas" });
    await write("reviewed.md");
    await end("publish", "reviewed.md");
    expect(await task()).toMatchObject({ slug: "reviewed.md", stage: "published" });
  } finally {
    setPublishing("direct");
  }
});
