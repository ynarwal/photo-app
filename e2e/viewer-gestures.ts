import { type Browser, expect, type Page } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { distinct } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export type Point = { x: number; y: number };

export async function joinedEvent(browser: Browser, page: Page, name: string): Promise<{ path: string; host: Page }> {
  const { host, path } = await hostEvent(browser, { name });
  await page.goto(path);
  await joinAs(page, "Alma");
  return { path, host };
}

// Adds photos through the picker, one at a time so they keep their order, and returns their ids, oldest first.
export async function addPhotos(page: Page, path: string, count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    await page.goto(path);
    const before = await page.locator("#grid button.open").count();
    await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
    await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(before + 1);
    await page.goto(path);
    ids.push((await page.locator("#grid button.open").first().getAttribute("data-id"))!);
  }
  return ids;
}

export const tile = (page: Page, id: string) => page.locator(`#grid button.open[data-id="${id}"]`);
export const viewer = (page: Page) => page.locator("#viewer");

// A real finger, moving in a straight line and lifting at the end unless told to stay.
// Each touch says when it happened, or a busy machine would turn a flick into a slow drag.
const FRAME_S = 1 / 60;
export async function drag(page: Page, start: Point, moved: Point, { staysDown = false, steps = 10 } = {}): Promise<() => Promise<void>> {
  const cdp = await page.context().newCDPSession(page);
  let timestamp = Date.now() / 1000;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start], timestamp });
  for (let i = 1; i <= steps; i++) {
    const point = { x: start.x + (moved.x * i) / steps, y: start.y + (moved.y * i) / steps };
    await page.evaluate(() => new Promise(requestAnimationFrame));
    timestamp += FRAME_S;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point], timestamp });
  }
  const lift = async () => {
    const liftedAt = staysDown ? Math.max(timestamp + FRAME_S, Date.now() / 1000) : timestamp + FRAME_S;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: liftedAt });
    await cdp.detach();
  };
  if (!staysDown) await lift();
  return lift;
}

// One finger pulls down and stays, then a second one lands beside it. Returns what lifts both.
export async function pullThenAddFinger(page: Page, start: Point, distance: number): Promise<() => Promise<void>> {
  const cdp = await page.context().newCDPSession(page);
  const STEPS = 10;
  let timestamp = Date.now() / 1000;
  const send = async (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: (Point & { id: number })[]) => {
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints, timestamp });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    timestamp += FRAME_S;
  };
  await send("touchStart", [{ ...start, id: 1 }]);
  for (let i = 1; i <= STEPS; i++) await send("touchMove", [{ x: start.x, y: start.y + (distance * i) / STEPS, id: 1 }]);
  await expect(viewer(page)).toHaveClass(/flying/);
  await send("touchStart", [{ x: start.x, y: start.y + distance, id: 1 }, { x: start.x + 60, y: start.y + 50, id: 2 }]);
  return async () => {
    await send("touchEnd", []);
    await cdp.detach();
  };
}

// A drag across the middle of the screen, by a share of its width and height.
export async function swipe(page: Page, share: Point): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const start = { x: width * (0.5 - share.x / 2), y: height * (0.45 - share.y / 2) };
  await drag(page, start, { x: width * share.x, y: height * share.y });
}
export const LEFT = { x: -0.7, y: 0 };
export const RIGHT = { x: 0.7, y: 0 };
export const UP = { x: 0, y: -0.5 };
export const DOWN = { x: 0, y: 0.4 };
