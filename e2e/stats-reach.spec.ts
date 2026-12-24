import { hostEvent } from "./host-event";
import { expect, test, type Locator, type Page } from "./test";
import { runSql } from "./worker";

const LARGEST_TEXT = "html, body { -webkit-text-size-adjust: 200% !important; text-size-adjust: 200% !important; }";
const SMALLEST_PHONE = { width: 320, height: 640 };

test.use({ viewport: SMALLEST_PHONE, isMobile: true, hasTouch: true });

async function openStats(host: Page, id: number): Promise<void> {
  runSql(`UPDATE photos SET created_at = ${Date.UTC(2027, 0, 15, 9)} WHERE event_id = ${id}`);
  await host.goto(`/host/events/${id}/stats`);
}

// The hours whose whole label is on the axis's one line.
function hoursShown(axis: Locator): Promise<string[]> {
  return axis.evaluate((el) => {
    const line = el.getBoundingClientRect();
    const isShown = (label: Element) => {
      const words = document.createRange();
      words.selectNodeContents(label);
      const { top, bottom, left, right } = words.getBoundingClientRect();
      const box = label.getBoundingClientRect();
      return top >= line.top - 1 && bottom <= line.bottom + 1 && left >= box.left - 1 && right <= box.right + 1;
    };
    return [...el.children].filter(isShown).map((label) => label.textContent!);
  });
}

test("the hours under the busy-hours chart stay whole and on one line, fewer of them with the largest text", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Large hours", photos: 3, viewport: SMALLEST_PHONE });
  await openStats(host, id);
  const axis = host.locator(".hour-axis");
  const usual = (await axis.boundingBox())!.height;
  expect(await hoursShown(axis)).toEqual(["00:00", "06:00", "12:00", "18:00", "24:00"]);

  await host.addStyleTag({ content: LARGEST_TEXT });
  await expect.poll(async () => (await axis.boundingBox())!.height).toBeGreaterThan(usual * 1.5);
  expect((await axis.boundingBox())!.height).toBeLessThan(usual * 2.5);
  expect(await hoursShown(axis)).toEqual(["00:00", "12:00", "24:00"]);
});

test("the hour a keyboard has reached in the chart is outlined, and its count is shown", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Outlined hour", photos: 3, viewport: SMALLEST_PHONE });
  await openStats(host, id);
  const bars = host.locator(".hours .bar");
  await bars.first().focus();
  await host.keyboard.press("Tab");
  await expect(bars.nth(1)).toBeFocused();
  await expect(host.locator("#hour-readout")).toHaveText(/^01:00: \d+ photos?$/);
  const outlineOf = (nth: number) => bars.nth(nth).evaluate((bar) => { const { stroke, strokeWidth } = getComputedStyle(bar); return { stroke, strokeWidth }; });
  const ink = await host.locator("body").evaluate((body) => getComputedStyle(body).color);
  expect(await outlineOf(1)).toEqual({ stroke: ink, strokeWidth: "2px" });
  expect((await outlineOf(2)).stroke).toBe("none");
});
