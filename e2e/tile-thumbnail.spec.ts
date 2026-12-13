import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const MAX_TILE_BYTES = 200 * 1024;

async function openEventAsGuest(browser: Browser, page: Page): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tt-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Thumb tiles ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
}

test("uploading tiles show the small thumbnail blob once it is made", async ({ browser, page }) => {
  await openEventAsGuest(browser, page);
  await page.locator("#pick").setInputFiles(
    ["a", "b", "c"].map((name) => ({ name: `${name}.png`, mimeType: "image/png", buffer: distinct(PNG) })),
  );

  const images = page.locator("#grid .uploading img");
  await expect(images).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const img = images.nth(i);
    await expect(img).toHaveAttribute("src", /^blob:/);
    const blob = await img.evaluate(async (el) => {
      const b = await (await fetch((el as HTMLImageElement).src)).blob();
      return { size: b.size, type: b.type };
    });
    expect(blob.size).toBeLessThan(MAX_TILE_BYTES);
    expect(blob.type).toBe("image/jpeg");
  }
});

test("a file that cannot be decoded shows its filename on the tile", async ({ browser, page }) => {
  await openEventAsGuest(browser, page);
  await page.locator("#pick").setInputFiles([{ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not an image " + RUN) }]);

  await expect(page.locator("#grid .uploading.no-preview")).toHaveCount(1);
  await expect(page.locator("#grid .uploading .filename")).toHaveText("broken.png");
});

test("the next photo's copies are ready before the first upload finishes", async ({ browser, page }) => {
  await openEventAsGuest(browser, page);
  let newestTileSrc: string | null = "not checked";
  let isFirst = true;
  await page.unroute("**/photos");
  await page.route("**/photos", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (!isFirst) return route.abort();
    isFirst = false;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    // New tiles go first in the grid, so the first tile is the second photo.
    newestTileSrc = await page.locator("#grid .uploading img").first().getAttribute("src");
    return route.abort();
  });
  await page.locator("#pick").setInputFiles(
    ["a", "b"].map((name) => ({ name: `${name}.png`, mimeType: "image/png", buffer: distinct(PNG) })),
  );

  await expect.poll(() => newestTileSrc, { timeout: 10_000 }).toMatch(/^blob:/);
});
