import { createHash, randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type Box = { x: number; y: number; width: number; height: number };

test.use({ reducedMotion: "no-preference" });

// Every animation of the flying photo starts paused, so the test can look at its first and last frames.
async function pauseFlights(page: Page) {
  await page.evaluate(() => {
    const flights: Animation[] = [];
    (window as unknown as { flights: Animation[] }).flights = flights;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args: Parameters<Element["animate"]>) {
      const animation = original.apply(this, args);
      if (this.id === "flyer") {
        animation.pause();
        flights.push(animation);
      }
      return animation;
    };
  });
}

function flightCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { flights: Animation[] }).flights.length);
}

async function seekFlight(page: Page, to: "end" | "finish") {
  await page.evaluate((to) => {
    const flight = (window as unknown as { flights: Animation[] }).flights.at(-1)!;
    if (to === "finish") flight.finish();
    else flight.currentTime = Number(flight.effect!.getTiming().duration);
  }, to);
}

// The part of the flying photo left showing after its clip and transform.
function shownFlyer(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const flyer = document.getElementById("flyer")!;
    const box = flyer.getBoundingClientRect();
    const scale = box.width / flyer.offsetWidth;
    const insets = [...getComputedStyle(flyer).clipPath.matchAll(/(-?[\d.e+-]+)px/g)].map((m) => Number(m[1]));
    const top = insets[0] ?? 0;
    const right = insets[1] ?? top;
    const bottom = insets[2] ?? top;
    const left = insets[3] ?? right;
    return {
      x: box.x + left * scale,
      y: box.y + top * scale,
      width: box.width - (left + right) * scale,
      height: box.height - (top + bottom) * scale,
    };
  });
}

function boxOf(element: ReturnType<Page["locator"]>): Promise<Box> {
  return element.evaluate((el) => el.getBoundingClientRect().toJSON() as Box);
}

function expectSameBox(actual: Box, expected: Box) {
  for (const key of ["x", "y", "width", "height"] as const) expect(Math.abs(actual[key] - expected[key])).toBeLessThan(1.5);
}

async function wideGuestPhoto(browser: Browser, page: Page) {
  const run = randomBytes(3).toString("hex");
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'flight-${run}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Flight party ${run}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-19");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  runSql(`UPDATE photos SET width = 4000, height = 2000 WHERE event_id = (SELECT id FROM events WHERE name = '${name}')`);
  await page.route("**/photos/*/display", () => {});
  await page.reload();
  await expect(page.locator("button.open").first()).toHaveAttribute("data-w", "4000");
  await expect.poll(() => page.locator("button.open img").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
}

test("a photo grows out of its square tile when opened and shrinks back into it on Escape", async ({ browser, page }) => {
  await wideGuestPhoto(browser, page);
  const tileImage = page.locator("button.open img").first();
  const tile = await boxOf(tileImage);
  await pauseFlights(page);

  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  expect(await flightCount(page)).toBe(1);
  expectSameBox(await shownFlyer(page), tile);
  await expect(tileImage).toHaveCSS("visibility", "hidden");
  await seekFlight(page, "end");
  const photo = await boxOf(page.locator("#placeholder"));
  expect(photo.width / photo.height).toBeCloseTo(2, 1);
  expectSameBox(await shownFlyer(page), photo);
  await seekFlight(page, "finish");
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);
  await expect(tileImage).toHaveCSS("visibility", "visible");

  await page.keyboard.press("Escape");
  await expect.poll(() => flightCount(page)).toBe(2);
  await expect(page.locator("#viewer")).toBeVisible();
  expectSameBox(await shownFlyer(page), photo);
  await seekFlight(page, "end");
  expectSameBox(await shownFlyer(page), await boxOf(tileImage));
  await seekFlight(page, "finish");
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(tileImage).toHaveCSS("visibility", "visible");
  await expect(page.locator("button.open").first()).toBeFocused();
});

test("dragging the photo down shrinks it under the finger and lets go into its tile without a jump", async ({ browser, page }) => {
  await wideGuestPhoto(browser, page);
  const tileImage = page.locator("button.open img").first();
  const tile = await boxOf(tileImage);
  await pauseFlights(page);
  await page.locator("button.open").first().click();
  await seekFlight(page, "finish");
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);
  const photo = await boxOf(page.locator("#placeholder"));

  const cdp = await page.context().newCDPSession(page);
  const start = { x: photo.x + photo.width * 0.75, y: photo.y + photo.height * 0.5 };
  const end = { x: start.x - 20, y: start.y + 240 };
  const STEPS = 12;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  for (let i = 1; i <= STEPS; i++) {
    const point = { x: start.x + ((end.x - start.x) * i) / STEPS, y: start.y + ((end.y - start.y) * i) / STEPS };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  const grabbedPoint = async () => {
    const shown = await shownFlyer(page);
    return { x: (end.x - shown.x) / shown.width, y: (end.y - shown.y) / shown.height };
  };
  await expect.poll(async () => Math.abs((await grabbedPoint()).y - 0.5)).toBeLessThan(0.02);
  expect((await grabbedPoint()).x).toBeCloseTo(0.75, 1);
  const dragged = await shownFlyer(page);
  expect(dragged.width).toBeLessThan(photo.width * 0.95);
  await expect(tileImage).toHaveCSS("visibility", "hidden");

  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await expect.poll(() => flightCount(page)).toBe(2);
  expectSameBox(await shownFlyer(page), dragged);
  await seekFlight(page, "end");
  expectSameBox(await shownFlyer(page), await boxOf(tileImage));
  await seekFlight(page, "finish");
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(tileImage).toHaveCSS("visibility", "visible");
});

test("a quick flick down closes the photo before it has been pulled far", async ({ browser, page }) => {
  await wideGuestPhoto(browser, page);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);
  const photo = await boxOf(page.locator("#placeholder"));

  const cdp = await page.context().newCDPSession(page);
  const start = { x: photo.x + photo.width / 2, y: photo.y + photo.height / 2 };
  // Each touch says when it happened, or a busy machine would turn the flick into a slow drag.
  const FRAME_S = 1 / 60;
  let timestamp = Date.now() / 1000;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start], timestamp });
  for (const dy of [20, 40, 115]) {
    await page.evaluate(() => new Promise(requestAnimationFrame));
    timestamp += FRAME_S;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x, y: start.y + dy }], timestamp });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: timestamp + FRAME_S });
  await cdp.detach();
  await expect(page.locator("#viewer")).toBeHidden();
});
