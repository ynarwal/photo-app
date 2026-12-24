import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PHONES = [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 740, height: 360 }];
const LONGER_THAN_ANY_HINT_MS = 60_000;

function createEvent(name: string, photoCount: number, justMe = 0): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, just_me) VALUES ('label-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()}, ${justMe});
     WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${photoCount})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at)
     SELECT '${randomBytes(4).toString("hex")}-0000-4000-8000-' || printf('%012x', i), (SELECT id FROM events WHERE share_token = '${token}'), 'Dan', 'image/jpeg', 1000 + i FROM n`,
  );
  return `/e/${token}`;
}

async function edges(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

for (const viewport of PHONES) {
  test(`at ${viewport.width} by ${viewport.height} the words Add photos stay under the + and start an upload when tapped`, async ({ browser }) => {
    const path = createEvent(`Label ${viewport.width}`, 40);
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(path);
    const words = page.locator("#add").getByText("Add photos", { exact: true });
    await expect(words).toBeInViewport({ ratio: 1 });
    await page.clock.runFor(LONGER_THAN_ANY_HINT_MS);
    await expect(words).toBeInViewport({ ratio: 1 });
    await page.reload();
    await expect(words).toBeInViewport({ ratio: 1 });

    const label = await edges(page, "#add .add-label");
    const add = await edges(page, "#add");
    expect(label.top).toBeGreaterThanOrEqual(add.bottom);
    expect(Math.abs((label.left + label.right) / 2 - (add.left + add.right) / 2)).toBeLessThan(2);
    for (const neighbour of ["#camera", "#me", "#download-all"]) {
      const other = await edges(page, neighbour);
      const isApart = other.right <= label.left || other.left >= label.right || other.bottom <= label.top || other.top >= label.bottom;
      expect(isApart, neighbour).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

    await words.click();
    await expect(page.locator("#name-sheet")).toBeVisible();
    await expect(page.locator("#viewer")).toBeHidden();
    await context.close();
  });
}

test("a tap beside the words does nothing, and the last photo scrolls clear of the bar", async ({ page }) => {
  const viewport = { width: 375, height: 667 };
  await page.setViewportSize(viewport);
  await page.goto(createEvent("Label beside", 40));
  await expect(page.locator("#grid figure")).toHaveCount(40);
  const label = await edges(page, "#add .add-label");
  await page.mouse.click(label.left - 20, label.top + 8);
  await expect(page.locator("dialog[open]")).toHaveCount(0);

  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const bar = await edges(page, "#bar");
  await expect.poll(async () => (await edges(page, "#grid figure:last-child")).bottom).toBeLessThanOrEqual(bar.top);
  expect(viewport.height - bar.top).toBeLessThanOrEqual(110);
});

test("the words are still there after the first photo, and the sample event shows them too", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(createEvent("Label after", 1));
  await joinAs(page, `Hana ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  const words = page.locator("#add").getByText("Add photos", { exact: true });
  await expect(words).toBeInViewport({ ratio: 1 });

  await page.goto("/demo");
  const chooser = page.waitForEvent("filechooser");
  await words.click();
  await chooser;
});

test("computers and view-only events don't show the words on their own", async ({ browser, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(createEvent("Label wide", 1));
  await expect(page.getByRole("button", { name: "Add photos" })).toBeVisible();
  await expect(page.locator(".add-label")).toBeHidden();

  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, baseURL: BASE_URL });
  const guest = await context.newPage();
  await guest.goto(createEvent("Label view only", 1, 1));
  await expect(guest.locator("#grid figure")).toHaveCount(1);
  await expect(guest.locator(".add-label")).toBeHidden();
  await context.close();
});

test("where guests can only look, the bottom bar still holds its buttons and covers nothing at the end of the page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const page = await context.newPage();
  await page.goto(createEvent("Looking", 6, 1));
  await expect(page.locator("#add")).toBeHidden();
  const bar = await edges(page, "#bar");
  for (const button of ["#me", "#download-all"]) {
    const box = await edges(page, button);
    expect(box.top, button).toBeGreaterThanOrEqual(bar.top);
    expect(box.bottom, button).toBeLessThanOrEqual(bar.bottom);
  }
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const invitation = page.locator("#create-event").getByRole("link").last();
  await expect(invitation).toBeInViewport({ ratio: 1 });
  expect((await invitation.boundingBox())!.y).toBeLessThan(bar.top);

  await page.goto(createEvent("Adding", 6));
  await expect(page.locator("#add")).toBeVisible();
  expect(await edges(page, "#bar")).toEqual(bar);
  await context.close();
});
