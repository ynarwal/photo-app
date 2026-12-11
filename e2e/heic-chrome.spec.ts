import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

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
