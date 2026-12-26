import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type Page, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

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
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 390, height: 710 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("button.open")).toHaveCount(2);
  // The first upload's message would otherwise come and go over the photo while a test measures it.
  await page.getByRole("button", { name: "Dismiss message" }).click();
  await expect(page.locator("#toast")).toBeHidden();
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);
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

for (const { then, isTurned, zoom } of [
  { then: "keeps its zoom", isTurned: false, zoom: "2.5" },
  { then: "loses its zoom when the phone is turned straight away", isTurned: true, zoom: "1" },
]) {
  test(`a double tap before the viewer has first been drawn ${then}`, async ({ browser, page }) => {
    await openFirstPhoto(browser, page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#viewer")).toBeHidden();
    await expect.poll(() => page.evaluate(() => history.state?.viewer === true)).toBe(false);

    const zooms = await page.evaluate(async (isTurned) => {
      const stage = document.querySelector<HTMLElement>("#stage")!;
      const drawTwice = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await drawTwice();
      document.querySelector<HTMLElement>("button.open")!.click();
      const { left, top, width, height } = stage.getBoundingClientRect();
      const finger = new Touch({ identifier: 1, target: stage, clientX: left + width / 2, clientY: top + height / 2 });
      for (let tap = 0; tap < 2; tap++) {
        stage.dispatchEvent(new TouchEvent("touchstart", { touches: [finger], changedTouches: [finger] }));
        stage.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [finger] }));
      }
      const atOnce = stage.dataset.zoom;
      if (isTurned) stage.style.width = `${width / 2}px`;
      await drawTwice();
      return { atOnce, onceDrawn: stage.dataset.zoom };
    }, isTurned);
    expect(zooms).toEqual({ atOnce: "2.5", onceDrawn: zoom });
  });
}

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

test("a zoomed photo dragged too far springs back until its edge meets the screen's", async ({ browser, page }) => {
  await openFirstPhoto(browser, page);
  const box = (await page.locator("#stage").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await doubleTap(page, x, y);
  await expect(page.locator("#full")).toHaveCSS("transform", /^matrix\(2\.5,/);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: box.y + 100 }] });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: box.y + 100 + i * 45 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  // The test photo is square, so it is as tall as the stage is wide.
  const restingY = (box.width * 2.5 - box.height) / 2;
  await expect.poll(() => page.locator("#full").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).f)).toBeCloseTo(restingY, 0);
});

test("swiping to a photo that has loaded never shows its blurred thumbnail", async ({ browser, page }) => {
  await openFirstPhoto(browser, page);
  await expect.poll(() => page.locator("#next-img").evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0)).toBe(true);
  await page.locator("#slide-full").evaluate((slide) => {
    new MutationObserver(() => {
      if (slide.classList.contains("loading")) slide.setAttribute("data-was-blurred", "1");
    }).observe(slide, { attributes: true, attributeFilter: ["class"] });
  });

  await page.locator("#stage").evaluate((el) => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
  await expect(page.locator("#position")).toHaveText("2 of 2");
  await expect(page.locator("#full")).toHaveAttribute("src", /\/display$/);
  await expect(page.locator("#slide-full")).not.toHaveAttribute("data-was-blurred");
});

test("on a phone the name and buttons make way for a zoomed photo after 3 seconds, and a tap brings them back", async ({ browser, page }) => {
  await openFirstPhoto(browser, page);
  const box = (await page.locator("#stage").boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await doubleTap(page, middle.x, middle.y);
  await expect(page.locator("#stage")).toHaveClass(/zoomed/);
  await expect(page.locator("#next")).toBeHidden();
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await expect(page.locator("#viewer-bar")).toBeHidden({ timeout: 6_000 });
  await expect(page.locator("#who")).toBeHidden();
  await page.touchscreen.tap(middle.x, middle.y);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await doubleTap(page, middle.x, middle.y);
  await expect(page.locator("#next")).toBeVisible();
});
