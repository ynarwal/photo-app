import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("on a 1280px screen the grid has six columns and the shutter floats bottom right", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'wide-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Wide ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await joinAs(guest, "Cleo");
  const files = ["a", "b", "c", "d", "e", "f", "g", "h"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await guest.locator("#pick").setInputFiles(files);
  await expect(guest.locator("#grid figure")).toHaveCount(8);

  await page.reload();
  await goToHostPage(page, "Guest page");
  await page.getByRole("button", { name: /^Welcome note/ }).click();
  await page.locator("#cover-change").click();
  await page.locator("#cover-grid .tile").first().click();
  await expect(page.locator(".cover-preview")).toHaveAttribute("src", /thumb$/);
  await guest.reload();
  await expect(guest.locator("#cover-open")).toBeVisible();
  const cover = (await guest.locator("#cover-open").boundingBox())!;
  expect(cover.height).toBe(40);
  const name = (await guest.locator("#top h1").boundingBox())!;
  const dateline = (await guest.locator("#dateline").boundingBox())!;
  const buttons = (await guest.locator("#top .actions").boundingBox())!;
  const coverMiddle = cover.y + cover.height / 2;
  expect(Math.abs(coverMiddle - (name.y + dateline.y + dateline.height) / 2)).toBeLessThanOrEqual(2);
  expect(Math.abs(coverMiddle - (buttons.y + buttons.height / 2))).toBeLessThanOrEqual(2);
  expect(name.x + name.width).toBeLessThanOrEqual(buttons.x);
  const firstRow = (await guest.locator("#grid figure").first().boundingBox())!;
  expect(firstRow.y + firstRow.height).toBeLessThanOrEqual(800);

  const tops = await guest.locator("#grid figure").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops.filter((top) => top === tops[0])).toHaveLength(6);

  const barPosition = await guest.locator("#bar").evaluate((el) => getComputedStyle(el).position);
  const barBox = await guest.locator("#bar").boundingBox();
  expect(barBox!.width).toBeLessThan(200);
  expect(barPosition).toBe("fixed");
  const border = await guest.locator("#bar").evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(border).toBe("0px");

  const shutter = (await guest.getByRole("button", { name: "Add photos" }).boundingBox())!;
  const gridRight = 1280 / 2 + 600;
  expect(gridRight - (shutter.x + shutter.width)).toBeLessThanOrEqual(48);
  expect(800 - (shutter.y + shutter.height)).toBeLessThanOrEqual(48);
  expect(shutter.width).toBe(72);

  await guest.locator("#status").evaluate((el) => {
    el.hidden = false;
    el.textContent = "Uploading 3 of 8 photos";
  });
  const status = (await guest.locator("#status").boundingBox())!;
  expect(status.x).toBeGreaterThanOrEqual(0);
  expect(status.x + status.width).toBeLessThanOrEqual(1280);
  expect(status.y + status.height).toBeLessThanOrEqual(shutter.y);

  const chooser = guest.waitForEvent("filechooser");
  await guest.getByRole("button", { name: "Add photos" }).click();
  await chooser;
  await guestContext.close();
  await context.close();
});

test("on a 1600px screen the shutter floats inside the grid's bottom right corner", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'huge-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 1600, height: 800 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Huge ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  const guestContext = await browser.newContext({ viewport: { width: 1600, height: 800 } });
  const guest = await guestContext.newPage();
  await guest.goto(new URL(link).pathname);
  await joinAs(guest, "Dana");

  const shutter = (await guest.getByRole("button", { name: "Add photos" }).boundingBox())!;
  const gridRight = 1600 / 2 + 600;
  expect(shutter.x + shutter.width).toBeLessThanOrEqual(gridRight);
  expect(gridRight - (shutter.x + shutter.width)).toBeGreaterThanOrEqual(23);
  expect(800 - (shutter.y + shutter.height)).toBeLessThanOrEqual(48);
  await guestContext.close();
  await context.close();
});
