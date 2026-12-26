import { randomUUID } from "node:crypto";
import { type Browser, expect, type Page, test } from "./test";
import { BASE_URL, RUN, runSqlForEvent, signedInHost } from "./regressions/helpers";
import { chooseFromMore } from "./viewer-more";
import { TODAY } from "./worker";

const PAST_BAR_HIDE_MS = 4_000;

type Box = { x: number; y: number; width: number; height: number };

async function openPhoto(browser: Browser, label: string, width = 900, height = 1600): Promise<Page> {
  const host = await signedInHost(browser, label);
  await host.goto("/host/new");
  const name = `${label} ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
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
  for (const id of ["who", "when", "position", "comments-btn", "like-full", "star-full", "download", "more-btn", "close"]) {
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

test("on a phone the name and the viewer's buttons stay, so the first tap on a button counts", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-stays");
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await expect(page.locator("#viewer .actions")).toHaveCSS("opacity", "1");
  await expect(page.locator("#who")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Cleo");
  await page.locator("#more-btn").click();
  await expect(page.locator("#more-sheet")).toBeVisible();
});

test("on a phone the viewer's buttons are icons with counts, whichever way it is held, and each still has a name", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-labels");
  const actions = page.locator("#viewer .actions");
  for (const size of [{ width: 375, height: 690 }, { width: 740, height: 360 }, { width: 932, height: 430 }]) {
    await page.setViewportSize(size);
    for (const name of ["Like", "Highlight", "Download"]) await expect(actions.getByRole(name === "Download" ? "link" : "button", { name, exact: true }), name).toBeVisible();
    await expect(actions.locator(".label").filter({ visible: true })).toHaveCount(0);
    await expect(page.locator("#like-full .n")).toBeVisible();
  }
  await page.setViewportSize({ width: 375, height: 690 });
  await expect(page.locator("#comments-btn-count")).toBeVisible();
  await page.locator("#more-btn").click();
  for (const label of ["Use as cover", "Add to album", "Copy link", "Delete"]) {
    await expect(page.locator("#more-sheet").getByText(label, { exact: true }), label).toBeVisible();
  }
});

test("on a phone a host's upright photo fills the screen's width, less a sliver", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-size", 1200, 1600);
  const photo = (await page.locator("#placeholder").boundingBox())!;
  expect(photo.width).toBeGreaterThan(0.95 * page.viewportSize()!.width);
});

test("on a phone the host's buttons stay in one row", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-row");
  const tops: number[] = [];
  for (const id of ["comments-btn", "like-full", "star-full", "download", "more-btn"]) tops.push((await page.locator(`#${id}`).boundingBox())!.y);
  expect(new Set(tops.map(Math.round)).size).toBe(1);
});

test("on a computer the host's buttons all stay in the bar, with no More", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-computer");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator("#comments-panel")).toBeVisible();
  for (const id of ["like-full", "star-full", "use-as-cover", "add-to-album", "delete", "copy-link", "download"]) {
    await expect(page.locator(`#${id}`), id).toBeVisible();
  }
  await expect(page.locator("#more-btn")).toBeHidden();
});

test("a host copies a photo's link from More, and Back then closes only the viewer", async ({ browser }) => {
  const page = await openPhoto(browser, "caption-more-link");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const event = page.url();
  await chooseFromMore(page, "Copy link to photo");
  await expect(page.locator("#toast")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`${event}#photo-`);
  await expect(page.locator("#more-sheet")).toBeHidden();
  await page.waitForFunction(() => history.state?.viewer === true);
  await page.goBack();
  await expect(page.locator("#viewer")).toBeHidden();
  expect(page.url()).toBe(event);
});
