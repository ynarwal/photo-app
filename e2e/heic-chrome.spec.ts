import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("picking several HEIC files decodes them one at a time", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'heic-serial-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Heic serial ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  // The stand-in decoder reports each start and end to the test, which counts how many overlap.
  let running = 0;
  let mostAtOnce = 0;
  let decodes = 0;
  await page.route("**/__decode/*", (route) => {
    const isStart = route.request().url().endsWith("/start");
    running += isStart ? 1 : -1;
    if (isStart) decodes += 1;
    mostAtOnce = Math.max(mostAtOnce, running);
    return route.fulfill({ status: 204 });
  });
  await page.route("**/assets/heic.*.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export async function decodeHeic() {
        await fetch("/__decode/start");
        await new Promise((resolve) => setTimeout(resolve, 300));
        await fetch("/__decode/end");
        // Each file gets different pixels, or the app stores the three as one duplicate photo.
        window.__decoded = (window.__decoded || 0) + 1;
        const pixels = new Uint8ClampedArray(8 * 8 * 4).fill(40 * window.__decoded);
        return new ImageData(pixels, 8, 8);
      }`,
    }),
  );

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(
    [1, 2, 3].map((n) => ({ name: `IMG_000${n}.HEIC`, mimeType: "", buffer: Buffer.from(`not really heic ${n}`) })),
  );

  await expect(page.locator("button.open")).toHaveCount(3);
  await expect(page.locator(".uploading")).toHaveCount(0);
  expect(decodes).toBeGreaterThanOrEqual(3);
  expect(mostAtOnce).toBe(1);
});

test("a HEIC file with no MIME type uploads from a browser that can't decode HEIC", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'heic-chrome-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Heic chrome ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  // Chromium can't decode HEIC. The real decoder is a 2 MB WebAssembly bundle, so stand in for it
  // with a script that returns a small image; the page must ask for it only because the browser failed.
  let decoderRequests = 0;
  await page.route("**/assets/heic.*.js", (route) => {
    decoderRequests += 1;
    return route.fulfill({
      contentType: "text/javascript",
      body: `export async function decodeHeic() {
        const pixels = new Uint8ClampedArray(8 * 8 * 4).fill(200);
        return new ImageData(pixels, 8, 8);
      }`,
    });
  });

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "IMG_0002.HEIC", mimeType: "", buffer: Buffer.from("not really heic") }]);

  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("button.open img")).toHaveJSProperty("complete", true);
  await expect(page.locator(".uploading")).toHaveCount(0);
  expect(decoderRequests).toBe(1);

  await page.locator("button.open").click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect.poll(() => page.locator("#full").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#full")).toHaveAttribute("src", /\/photos\//);
});

test("a HEIC file picked with no signal waits, then uploads when the converter can be downloaded", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'heic-offline-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Heic offline ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  let hasSignal = false;
  await page.route(/\/assets\/heic\.[0-9a-f]+\.js/, (route) => {
    if (!hasSignal) return route.abort("internetdisconnected");
    return route.fulfill({
      contentType: "text/javascript",
      body: `export async function decodeHeic() {
        return new ImageData(new Uint8ClampedArray(8 * 8 * 4).fill(120), 8, 8);
      }`,
    });
  });

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.context().setOffline(true);
  await page.locator("#pick").setInputFiles([{ name: "IMG_0003.HEIC", mimeType: "", buffer: Buffer.from("not really heic") }]);
  await expect(page.locator(".uploading.no-preview")).toHaveCount(1);
  await expect(page.locator("#status")).toHaveText("1 photo waiting for signal");

  await page.context().setOffline(false);
  await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1);
  await expect(page.locator("#status")).toHaveText("1 photo waiting for signal");
  hasSignal = true;
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator(".uploading")).toHaveCount(0);
});
