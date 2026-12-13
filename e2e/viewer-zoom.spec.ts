import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type Page, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function pinchOut(page: Page, fromGap: number, toGap: number) {
  const cdp = await page.context().newCDPSession(page);
  const box = (await page.locator("#stage").boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const points = (gap: number) => [
    { x: cx - gap / 2, y: cy, id: 1 },
    { x: cx + gap / 2, y: cy, id: 2 },
  ];
  const STEPS = 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(fromGap) });
  for (let i = 1; i <= STEPS; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(fromGap + ((toGap - fromGap) * i) / STEPS) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function swipeLeft(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const box = (await page.locator("#stage").boundingBox())!;
  const y = box.y + box.height / 2;
  const startX = box.x + box.width * 0.8;
  const STEPS = 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: startX, y }] });
  for (let i = 1; i <= STEPS; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startX - (box.width * 0.6 * i) / STEPS, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function doubleTap(page: Page, x: number, y: number) {
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < 2; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await cdp.detach();
}

async function openFirstPhoto(browser: Browser, page: Page) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'zoom-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Zoom party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-16");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 390, height: 710 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("button.open")).toHaveCount(2);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  // The page takes no input until the tile-to-photo view transition ends.
  await page.waitForFunction(() => !document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith("::view-transition")));
}

test("double-tapping zooms a photo to 2.5x, loads the full size, and double-tapping again resets", async ({ browser, page }) => {
  await openFirstPhoto(browser, page);
  const box = (await page.locator("#stage").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await doubleTap(page, x, y);
  await expect(page.locator("#full")).toHaveCSS("transform", /^matrix\(2\.5,/);
  await expect(page.locator("#full")).toHaveAttribute("src", /\/original$/);

  await doubleTap(page, x, y);
  await expect(page.locator("#full")).toHaveCSS("transform", "none");
  await expect(page.locator("#stage")).toHaveAttribute("data-zoom", "1");
});

test("pinching zooms a photo, loads the full size, stops swiping and resets on the next photo", async ({ browser, page }) => {
  await openFirstPhoto(browser, page);
  const first = await page.locator("#full").getAttribute("src");
  const position = await page.locator("#position").textContent();

  await pinchOut(page, 40, 400);
  const scale = Number(await page.locator("#stage").getAttribute("data-zoom"));
  expect(scale).toBeGreaterThan(1.5);
  expect(scale).toBeLessThanOrEqual(4);
  await expect(page.locator("#full")).toHaveAttribute("src", /\/original$/);
  await expect(page.locator("#stage")).toHaveCSS("overflow-x", "hidden");

  await swipeLeft(page);
  await expect(page.locator("#position")).toHaveText(position!);

  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#stage")).toHaveAttribute("data-zoom", "1");
  await expect(page.locator("#full")).toHaveAttribute("src", /\/display$/);
  expect(await page.locator("#full").getAttribute("src")).not.toBe(first);
  await expect(page.locator("#stage")).toHaveCSS("overflow-x", "auto");
});
