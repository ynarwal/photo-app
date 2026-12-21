import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { BASE_URL, distinct, runSql } from "./worker";
import { joinAs } from "./join";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

async function signedInHost(browser: Browser, label: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'camera-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function newEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

async function newEventLink(browser: Browser, label: string): Promise<string> {
  const host = await signedInHost(browser, label);
  const path = await newEvent(host, `Camera ${label} ${RUN}`);
  await host.context().close();
  return path;
}

test("Take a photo opens the camera for one photo and Add photos opens the gallery for several", async ({ browser, page }) => {
  await page.goto(await newEventLink(browser, "picker"));
  const camera = page.getByRole("button", { name: "Take a photo" });

  const firstChooser = page.waitForEvent("filechooser");
  await camera.click();
  const sheet = page.locator("#name-sheet");
  await sheet.getByLabel("Your name").fill("Cleo");
  await sheet.getByRole("button", { name: "Choose photos" }).click();
  const first = await firstChooser;
  expect(first.isMultiple()).toBe(false);
  expect(await first.element().getAttribute("capture")).toBe("environment");
  await expect(camera).toBeFocused();
  await first.setFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.waitForFunction(() => !history.state?.sheet);

  const galleryChooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  const gallery = await galleryChooser;
  expect(gallery.isMultiple()).toBe(true);
  expect(await gallery.element().getAttribute("capture")).toBeNull();
  await gallery.setFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(2);

  const againChooser = page.waitForEvent("filechooser");
  await camera.click();
  const again = await againChooser;
  expect(again.isMultiple()).toBe(false);
  expect(await again.element().getAttribute("capture")).toBe("environment");
  await again.setFiles({ name: "c.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("button.open")).toHaveCount(3);
});

for (const width of [320, 360]) {
  test(`at ${width}px the camera button sits between the shutter and Download all without touching either`, async ({ browser, page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(await newEventLink(browser, `fit-${width}`));
    await joinAs(page, "Cleo");
    await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
    await expect(page.locator("button.open")).toHaveCount(1);
    const download = page.getByRole("link", { name: "Download all" });
    await expect(download).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    const shutterBox = (await page.getByRole("button", { name: "Add photos" }).boundingBox())!;
    const cameraBox = (await page.getByRole("button", { name: "Take a photo" }).boundingBox())!;
    const downloadBox = (await download.boundingBox())!;
    expect(cameraBox.width).toBeGreaterThanOrEqual(44);
    expect(cameraBox.height).toBeGreaterThanOrEqual(44);
    expect(cameraBox.x).toBeGreaterThanOrEqual(shutterBox.x + shutterBox.width);
    expect(cameraBox.x + cameraBox.width).toBeLessThanOrEqual(downloadBox.x);
    expect(Math.abs(cameraBox.y + cameraBox.height / 2 - (shutterBox.y + shutterBox.height / 2))).toBeLessThan(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("from 900px the camera button is hidden and the shutter floats on its own", async ({ browser, page }) => {
  await page.goto(await newEventLink(browser, "wide"));
  await joinAs(page, "Cleo");
  const camera = page.locator("#camera");
  await expect(camera).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(camera).toBeHidden();
  await expect(page.getByRole("button", { name: "Add photos" })).toBeVisible();
});

test("the album sheet opened by Take a photo goes on to the camera and hands focus back to the camera button", async ({ browser }) => {
  const host = await signedInHost(browser, "album");
  const name = `Camera album ${RUN}`;
  const path = await newEvent(host, name);
  const eventId = JSON.parse(runSql(`SELECT id FROM events WHERE name = '${name}'`))[0].results[0].id as number;
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${eventId}, 'Toasts', 0)`);
  await host.goto(path);

  const camera = host.getByRole("button", { name: "Take a photo" });
  await camera.click();
  await expect(host.locator("#album-sheet")).toBeVisible();
  const chooser = host.waitForEvent("filechooser");
  await host.locator("#album-sheet").getByLabel("Toasts").check();
  await host.getByRole("button", { name: "Choose photos" }).click();
  const picked = await chooser;
  expect(picked.isMultiple()).toBe(false);
  expect(await picked.element().getAttribute("capture")).toBe("environment");
  await expect(camera).toBeFocused();
});

test("the sample's camera button opens the camera and shows a pretend upload without sending anything", async ({ page }) => {
  await page.goto("/demo");
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Take a photo" }).click();
  const picked = await chooser;
  expect(picked.isMultiple()).toBe(false);
  expect(await picked.element().getAttribute("capture")).toBe("environment");
  await picked.setFiles({ name: "mine.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#grid figure[data-demo='done']")).toHaveCount(1);
  expect(posts).toEqual([]);
});
