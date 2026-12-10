import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests like and unlike a photo from the viewer", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `likes-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Likes party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  const gridLike = page.locator("figure button.like");
  await expect(gridLike).toBeHidden();
  await page.locator("button.open").click();
  await expect(page.locator("#like-full .n")).toHaveText("0");
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("1");

  await page.reload();
  await page.locator("button.open").click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("1");
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full .n")).toHaveText("0");
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "false");
});

test("grid tiles sit edge to edge with 2px gaps and nothing under them", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'edge-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Edge party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = ["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: PNG }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#grid figure")).toHaveCount(4);

  const boxes = await page.locator("#grid figure").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  const sideGap = boxes[1].left - boxes[0].right;
  const rowGap = boxes[3].top - boxes[0].bottom;
  expect(sideGap).toBeGreaterThanOrEqual(0);
  expect(sideGap).toBeLessThanOrEqual(2);
  expect(rowGap).toBeGreaterThanOrEqual(0);
  expect(rowGap).toBeLessThanOrEqual(2);
});
