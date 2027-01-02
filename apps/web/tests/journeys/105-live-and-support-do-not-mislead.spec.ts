/**
 * Live says what is so when something goes wrong: a cancelled meeting offers
 * no way in, a price too high is said at its field, and without a network
 * nothing waits unseen to go out later.
 */
import type { Page } from "@playwright/test";
import type {
  Meeting,
  WorkshopAdmin,
  WorkshopTimelineResponse,
} from "@veolms/contracts";

import { API } from "./support/chatFiles";
import { WEB_URL } from "./support/ports";
import { expect, test } from "./support/test";

const OFFLINE = /^You are offline\./u;
const mark = (word: string) => `${word}${Date.now().toString(36)}`;
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });

async function create<Made>(page: Page, path: string, data: object) {
  const answer = await page.request.post(`${API}${path}`, { data });
  expect(answer.ok(), await answer.text()).toBe(true);
  return (await answer.json()).data as Made;
}
async function read<Found>(page: Page, path: string) {
  return (await (await page.request.get(`${API}${path}`)).json()).data as Found;
}
const plan = (page: Page, title: string) =>
  create<Meeting>(page, "/meetings", {
    title,
    timeZone: "Asia/Kolkata",
    startsAt: new Date(Date.now() + 48 * 60 * 60_000).toISOString(),
    durationMinutes: 60,
  });

test("the page of a cancelled meeting only says that it is cancelled", async ({
  page,
  academy,
}) => {
  await academy.signInAsAdmin();
  const { workshop } = await plan(page, mark("off"));
  await page.goto(`/workshops/${workshop.slug}`);
  await expect(button(page, /^Join/u).first()).toBeVisible({ timeout: 60_000 });
  await expect(button(page, /calendar/iu).first()).toBeVisible();

  await create(page, `/meetings/${workshop.id}/cancel`, {});
  await page.reload();
  await expect(page.getByText("This meeting was cancelled")).toBeVisible({
    timeout: 60_000,
  });
  await expect(button(page, /^(?:Join|Open)/u)).toHaveCount(0);
  await expect(button(page, /calendar/iu)).toHaveCount(0);
  await expect(page.getByText(/Join from here|^Starts/u)).toHaveCount(0);
});

test("a price or a number of seats that cannot be is said at its field", async ({
  page,
  academy,
}) => {
  await academy.signInAsAdmin();
  const made = await create<WorkshopAdmin>(page, "/workshops/admin", {
    title: mark("price"),
    sessions: [],
  });
  await page.goto(`/workshops/${made.id}/edit?kind=workshops&tab=edit`);
  await button(page, /^More options/u).click({ timeout: 60_000 });
  await page.getByRole("switch", { name: "Learners pay for it" }).click();
  const field = (label: RegExp) =>
    page.locator("label").filter({ has: page.getByLabel(label) });
  const price = field(/^Price/u);
  const seats = field(/^Seats/u);
  const save = (rupees: string, places = "") =>
    test.step(`${rupees} rupees, ${places || "no"} seats`, async () => {
      await price.getByRole("spinbutton").fill(rupees);
      await seats.getByRole("spinbutton").fill(places);
      await button(page, "Save").click();
    });

  await save("100000000");
  await expect(price).toContainText("The highest price is ₹5,00,000");
  await save("0.001");
  await expect(price).toContainText("The lowest price is ₹1");
  await save("1.234");
  await expect(price).toContainText("No more than two decimals");
  await save("499", "1000000000");
  await expect(seats).toContainText("Up to 1,00,000 seats");
  await save("499", "0");
  await expect(seats).toContainText("1 or more");
  const saved = () => read<WorkshopAdmin>(page, `/workshops/admin/${made.id}`);
  expect((await saved()).priceMinor).toBeNull();
  await save("500000", "100000");
  await expect
    .poll(saved)
    .toMatchObject({ priceMinor: 50_000_000, capacity: 100_000 });
});

test("a workshop whose price is from before the limits is saved with a new title", async ({
  page,
  academy,
}) => {
  await academy.signInAsAdmin();
  const made = await create<WorkshopAdmin>(page, "/workshops/admin", {
    title: mark("old"),
    priceMinor: 49_900,
    sessions: [],
  });
  const path = `/workshops/admin/${made.id}`;
  // The server takes no such price any more, so the page is told of one.
  let old = 0;
  let links: WorkshopAdmin["resources"] | undefined;
  const sent: unknown[] = [];
  await page.route(`${API}${path}`, async (route) => {
    if (route.request().method() === "PATCH")
      sent.push(route.request().postDataJSON());
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    body.data.priceMinor = old;
    if (links) body.data.resources = links;
    return route.fulfill({ response, json: body });
  });
  for (old of [99, 50_000_001]) {
    await page.goto(`/workshops/${made.id}/edit?kind=workshops&tab=edit`);
    const title = mark(`kept${old}x`);
    await page.getByLabel(/^Title/u).fill(title, { timeout: 60_000 });
    await button(page, "Save").click();
    await expect.poll(() => sent.at(-1)).toEqual({ title });
    await expect
      .poll(() => read<WorkshopAdmin>(page, path))
      .toMatchObject({ title, priceMinor: 49_900 });
  }

  // So is a link from before the rule for its address, put right.
  links = [{ title: "Notes", url: "ftp://example.com/notes" }];
  await page.goto(`/workshops/${made.id}/edit?kind=workshops&tab=edit`);
  await button(page, /^More options/u).click({ timeout: 60_000 });
  await page.getByLabel("Address of link 1").fill("https://example.com/notes");
  await button(page, "Save").click();
  await expect
    .poll(() => read<WorkshopAdmin>(page, path))
    .toMatchObject({
      resources: [{ title: "Notes", url: "https://example.com/notes" }],
      priceMinor: 49_900,
    });
  expect(sent).toHaveLength(3);
  links = undefined;

  // Another price is looked at as always.
  await page.goto(`/workshops/${made.id}/edit?kind=workshops&tab=edit`);
  await button(page, /^More options/u).click({ timeout: 60_000 });
  const price = page
    .locator("label")
    .filter({ has: page.getByLabel(/^Price/u) });
  await price.getByRole("spinbutton").fill("500002");
  await button(page, "Save").click();
  await expect(price).toContainText("The highest price is ₹5,00,000");
  expect(sent).toHaveLength(3);
});

test("without a network a meeting is not made or changed later, and its forms can be left", async ({
  page,
  context,
  academy,
}) => {
  await academy.signInAsAdmin();
  const title = mark("off");
  const { workshop } = await plan(page, title);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && /\/meetings/u.test(request.url()))
      writes.push(request.url());
  });

  await page.goto("/workshops?meeting=new");
  const name = page.getByLabel("Name (optional)");
  await name.fill(`${title} new`, { timeout: 60_000 });
  await context.setOffline(true);
  await button(page, "Create and get link").click();
  await expect(page.getByRole("alert").getByText(OFFLINE)).toBeVisible();
  await expect(name).toHaveValue(`${title} new`);
  await button(page, "Cancel").click();
  await expect(name).toBeHidden();
  await context.setOffline(false);

  await page.goto(`/workshops?meeting=${workshop.id}`);
  await button(page, "More for this meeting").click({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: "Change name or time" }).click();
  const change = page.getByRole("dialog", { name: "Change meeting" });
  await change.getByLabel("Name", { exact: true }).fill(`${title} moved`);
  await context.setOffline(true);
  await change.getByRole("button", { name: "Save", exact: true }).click();
  await expect(change.getByText(OFFLINE)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(change).toBeHidden();

  await button(page, /^Who can join/u).click();
  await page.getByRole("menuitem", { name: /^Anyone/u }).click();
  await expect(page.getByRole("status").getByText(OFFLINE)).toBeVisible();

  // Back online, nothing that was given up goes out by itself.
  await context.setOffline(false);
  await page.waitForTimeout(2_000);
  expect(writes).toEqual([]);
  const list = await read<WorkshopTimelineResponse>(
    page,
    `/workshops/admin/timeline?kind=meeting&search=${title}`,
  );
  expect(list.items.map((item) => item.title)).toEqual([title]);
});

test("a search too long finds nothing and is no fault of ours", async ({
  page,
  academy,
}) => {
  await academy.signInAsAdmin();
  const ours = page.getByText(/Something went wrong/u);
  const long = "word ".repeat(80);
  await page.goto("/workshops");
  await page
    .getByRole("searchbox", { name: "Search meetings" })
    .fill(long, { timeout: 60_000 });
  await expect(page.getByText("Nothing found in Meetings")).toBeVisible();
  await expect(ours).toHaveCount(0);
});

test("an address that names nothing says so", async ({ page, academy }) => {
  await academy.signInAsAdmin();
  const ours = page.getByText(/Something went wrong/u);
  for (const [address, subject] of [
    ["/workshops?meeting=abc", "this meeting"],
    [`/workshops/${crypto.randomUUID()}/edit?kind=workshops`, "this workshop"],
  ]) {
    await test.step(address!, async () => {
      await page.goto(address!);
      await expect(
        page.getByText(new RegExp(`We couldn.t find ${subject}`, "u")),
      ).toBeVisible({ timeout: 60_000 });
      await expect(ours).toHaveCount(0);
      await expect(button(page, "Try again")).toHaveCount(0);
    });
  }
});

test("the keyboard has a place after a meeting is cancelled and a workshop deleted", async ({
  page,
  academy,
}) => {
  await academy.signInAsAdmin();
  const title = mark("gone");
  await plan(page, title);
  await create(page, "/workshops/admin", { title, sessions: [] });
  for (const [address, open, menu, entry, yes] of [
    [
      "/workshops",
      title,
      "More for this meeting",
      "Cancel meeting",
      "Cancel meeting",
    ],
    [
      "/workshops?kind=workshops",
      title,
      "More for this workshop",
      "Delete workshop",
      /^Delete/u,
    ],
  ] as const) {
    await page.goto(address);
    await page
      .getByRole("main")
      .getByRole("listitem")
      .getByRole("button", { name: open, exact: true })
      .last()
      .press("Enter", { timeout: 60_000 });
    await button(page, menu).press("Enter");
    await page.getByRole("menuitem", { name: entry }).press("Enter");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: yes })
      .last()
      .press("Enter");
    await expect(button(page, menu)).toHaveCount(0);
    await expect(button(page, "New meeting")).toBeFocused();
  }
});
