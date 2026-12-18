import { randomUUID } from "node:crypto";
import { type Browser, expect, type Page, test } from "./test";
import { BASE_URL, RUN, runSqlForEvent, signedInHost } from "./regressions/helpers";

const PAST_BAR_HIDE_MS = 4_000;

type Box = { x: number; y: number; width: number; height: number };

async function openPhoto(browser: Browser, label: string, width = 900, height = 1600): Promise<Page> {
  const host = await signedInHost(browser, label);
  await host.goto("/host/new");
  const name = `${label} ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) => [
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at, width, height) VALUES ('${randomUUID()}', ${id}, 'Cleo', 'image/jpeg', ${Date.now()}, ${width}, ${height})`,
  ]);
  await host.clock.install();
  await host.route("**/photos/*/display", () => {});
  await host.goto(new URL(link, BASE_URL).pathname);
  await host.locator("button.open").first().click();
  await expect(host.locator("#viewer")).toBeVisible();
  return host;
}

function overlaps(a: Box, b: Box): boolean {
  const isApartAcross = a.x + a.width <= b.x || b.x + b.width <= a.x;
  const isApartDown = a.y + a.height <= b.y || b.y + b.height <= a.y;
  return !isApartAcross && !isApartDown;
}

async function expectPhotoUncovered(page: Page, ratio: number) {
  const photo = (await page.locator("#placeholder").boundingBox())!;
  expect(photo.width / photo.height).toBeCloseTo(ratio, 1);
  for (const id of ["who", "when", "position", "comments-btn", "like-full", "star-full", "delete", "download", "close"]) {
    const box = (await page.locator(`#${id}`).boundingBox())!;
    expect(overlaps(box, photo), id).toBe(false);
  }
}

test("on a phone nothing in the viewer covers a tall photo", async ({ browser }) => {
  await expectPhotoUncovered(await openPhoto(browser, "caption-tall"), 9 / 16);
});

test("on a phone on its side nothing in the viewer covers a wide photo", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-wide", 1600, 900);
  await page.setViewportSize({ width: 740, height: 360 });
  await expectPhotoUncovered(page, 16 / 9);
});

test("on a phone the name stays after the viewer's buttons fade", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-stays");
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeHidden();
  await expect(page.locator("#download")).toBeHidden();
  await expect(page.locator("#who")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Cleo");
});

test("on a phone every viewer button says what it does", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-labels");
  for (const label of ["Comment", "Likes", "Highlight", "Use as cover", "Add to album", "Delete", "Copy link", "Download"]) {
    await expect(page.locator("#viewer .actions").getByText(label, { exact: true }), label).toBeVisible();
  }
});
