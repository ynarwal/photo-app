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

test("an iPhone HEIC photo is stored as JPEG so it opens and downloads in any browser", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'heic-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Heic party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  // Chromium can't decode HEIC, so stand in for an iPhone's decoder: HEIC files decode as a PNG.
  await page.addInitScript((png: string) => {
    const real = window.createImageBitmap.bind(window);
    const pngBlob = new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" });
    window.createImageBitmap = ((source: ImageBitmapSource) =>
      real(source instanceof Blob && source.type === "image/heic" ? pngBlob : source)) as typeof window.createImageBitmap;
  }, PNG.toString("base64"));

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from("not really heic") }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("button.open img")).toHaveJSProperty("complete", true);

  await page.locator("button.open").click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect.poll(() => page.locator("#full").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  expect((await download).suggestedFilename()).toMatch(/\.jpg$/);
});
