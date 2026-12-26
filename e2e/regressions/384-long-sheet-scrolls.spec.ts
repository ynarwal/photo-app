import { expect, test, type Page } from "../test";
import { BASE_URL, RUN, runSqlForEvent, signedInHost } from "./helpers";
import { TODAY } from "../worker";

const UPLOADERS = 30;

test("a long filter sheet fits a 360x640 phone and scrolls to its last choice", async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, "long-sheet");
  await host.setViewportSize({ width: 360, height: 640 });
  await host.goto("/host/new");
  const name = `Long sheet ${RUN}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) =>
    Array.from({ length: UPLOADERS }, (_, i) => {
      const n = String(i + 1).padStart(2, "0");
      return `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('00000000-0000-4000-8000-${RUN}0000${n}', ${id}, 'Guest ${n}', 'image/png', ${Date.now() + i})`;
    }),
  );

  await host.goto(new URL(link, BASE_URL).pathname);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  const sheet = host.locator("#filter-sheet");
  await expect(sheet).toBeVisible();
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const box = (await sheet.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  expect(box.height).toBeLessThanOrEqual(640 - 32 + 1);

  const last = sheet.getByRole("radio", { name: `Guest ${UPLOADERS}` });
  await last.scrollIntoViewIfNeeded();
  const lastBox = (await last.boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(640);
  expect(await sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  const close = sheet.getByRole("button", { name: "Close" });
  const closeBox = (await close.boundingBox())!;
  expect(closeBox.y).toBeGreaterThanOrEqual((await sheet.boundingBox())!.y);
  expect(closeBox.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(sheet).toBeHidden();
});

// `variant` is one hex digit, so each test seeds its own photo ids.
async function openLongSheet(host: Page, variant: string) {
  await host.setViewportSize({ width: 360, height: 640 });
  await host.goto("/host/new");
  const name = `Swipe sheet ${RUN} ${variant}`;
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  runSqlForEvent(name, (id) =>
    Array.from({ length: UPLOADERS }, (_, i) => {
      const n = String(i + 1).padStart(2, "0");
      return `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('00000000-0000-4000-8000-${RUN}${variant}000${n}', ${id}, 'Guest ${n}', 'image/png', ${Date.now() + i})`;
    }),
  );
  await host.goto(new URL(link, BASE_URL).pathname);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  const sheet = host.locator("#filter-sheet");
  await expect(sheet).toBeVisible();
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return sheet;
}

async function touchDrag(page: Page, x: number, fromY: number, toY: number) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await send("touchStart", fromY);
  for (let i = 1; i <= 10; i++) await send("touchMove", fromY + ((toY - fromY) * i) / 10);
  await send("touchEnd", toY);
}

test("a real touch swipe down at the top closes the long sheet", async ({ browser }) => {
  const host = await signedInHost(browser, "swipe-top");
  const sheet = await openLongSheet(host, "1");
  const box = (await sheet.boundingBox())!;
  await touchDrag(host, box.x + box.width / 2, box.y + 20, box.y + 200);
  await expect(sheet).toBeHidden();
});

test("a real touch swipe down in a scrolled long sheet keeps it open", async ({ browser }) => {
  const host = await signedInHost(browser, "swipe-scrolled");
  const sheet = await openLongSheet(host, "2");
  await sheet.evaluate((el) => { el.scrollTop = 200; });
  const box = (await sheet.boundingBox())!;
  await touchDrag(host, box.x + box.width / 2, box.y + 100, box.y + 300);
  await expect(sheet).toBeVisible();
});
