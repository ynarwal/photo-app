import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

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
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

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

test("only two uploading and two waiting photos have their copies made", async ({ browser, page }) => {
  // Making a copy starts by opening the picked file, in the same task that showed the last copy.
  await page.addInitScript(() => {
    const opened: string[] = [];
    Object.assign(window, { opened });
    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = (source) => {
      if (source instanceof File) opened.push(source.name);
      return createObjectURL(source);
    };
  });
  await openEventAsGuest(browser, page);
  await page.unroute("**/photos");
  await page.route("**/photos", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return new Promise(() => {});
  });
  await page.locator("#pick").setInputFiles(
    ["a", "b", "c", "d", "e", "f"].map((name) => ({ name: `${name}.png`, mimeType: "image/png", buffer: distinct(PNG) })),
  );

  await expect(page.locator("#grid .uploading img")).toHaveCount(6);
  const countBlobs = () =>
    page.locator("#grid .uploading img").evaluateAll((imgs) => imgs.filter((el) => (el.getAttribute("src") ?? "").startsWith("blob:")).length);
  await expect.poll(countBlobs, { timeout: 10_000 }).toBe(4);
  const opened = await page.evaluate(() => (window as unknown as { opened: string[] }).opened);
  expect([...new Set(opened)].sort()).toEqual(["a.png", "b.png", "c.png", "d.png"]);
  expect(await countBlobs()).toBe(4);
});
