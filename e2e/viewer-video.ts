import { randomBytes } from "node:crypto";
import { type Browser, expect, type Page } from "./test";
import { createPaidEvent, signedInHost } from "./clips";
import { joinAs } from "./join";

const RUN = randomBytes(3).toString("hex");

export type Point = { x: number; y: number };

export async function joinedEvent(browser: Browser, page: Page, name: string): Promise<{ path: string; host: Page }> {
  const host = await signedInHost(browser, `video-${name}-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Video ${name} ${RUN}`);
  await page.goto(path);
  await joinAs(page, "Alma");
  return { path, host };
}

export const tile = (page: Page, id: string) => page.locator(`#grid button.open[data-id="${id}"]`);
export const viewer = (page: Page) => page.locator("#viewer");
export const video = (page: Page, id: string) => page.locator(`#slide-full video.shown[src$="/photos/${id}/clip"]`);
const anyVideo = (page: Page, id: string) => page.locator(`#slide-full video[src$="/photos/${id}/clip"]`);

export async function isPlaying(page: Page, id: string): Promise<boolean> {
  return anyVideo(page, id).evaluateAll((videos) => videos.some((element) => element instanceof HTMLVideoElement && !element.paused));
}

const playedSeconds = (page: Page, id: string) => video(page, id).evaluate((el) => (el as HTMLVideoElement).currentTime);
export const isMuted = (page: Page, id: string) => video(page, id).evaluate((el) => (el as HTMLVideoElement).muted);

export async function expectPlaying(page: Page, id: string): Promise<void> {
  await expect(video(page, id)).toHaveCount(1);
  await expect.poll(() => isPlaying(page, id)).toBe(true);
  const from = await playedSeconds(page, id);
  await expect.poll(() => playedSeconds(page, id)).not.toBe(from);
}

// A real finger, moving in a straight line and lifting at the end unless told to stay.
export async function drag(page: Page, start: Point, moved: Point, { staysDown = false } = {}): Promise<() => Promise<void>> {
  const cdp = await page.context().newCDPSession(page);
  const STEPS = 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  for (let i = 1; i <= STEPS; i++) {
    const point = { x: start.x + (moved.x * i) / STEPS, y: start.y + (moved.y * i) / STEPS };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  const lift = async () => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  };
  if (!staysDown) await lift();
  return lift;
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
