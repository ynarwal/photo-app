import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const KEYBOARD = 300;

// Playwright has no on-screen keyboard, so a stand-in visualViewport shrinks the way a phone's does when one opens.
async function fakeVisualViewport(page: Page) {
  await page.addInitScript(() => {
    const visible = new EventTarget();
    let height = window.innerHeight;
    Object.defineProperties(visible, {
      height: { get: () => height },
      offsetTop: { value: 0 },
      scale: { value: 1 },
      keyboard: {
        set: (keyboard: number) => {
          height = window.innerHeight - keyboard;
          visible.dispatchEvent(new Event("resize"));
        },
      },
    });
    Object.defineProperty(window, "visualViewport", { value: visible });
  });
}

async function setKeyboard(page: Page, keyboard: number) {
  await page.evaluate((height) => {
    if (window.visualViewport) Reflect.set(window.visualViewport, "keyboard", height);
  }, keyboard);
}

async function edgesOf(element: Locator): Promise<{ top: number; bottom: number }> {
  const box = await element.boundingBox();
  return box ? { top: box.y, bottom: box.y + box.height } : { top: Number.NaN, bottom: Number.NaN };
}

test("an open sheet and its field sit above the phone keyboard", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'keyboard-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Keyboard party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = (await host.locator("section.event .link").getAttribute("data-link")) ?? "";

  await fakeVisualViewport(page);
  await page.goto(new URL(link).pathname);
  await page.getByRole("button", { name: "Add photos" }).click();
  const sheet = page.locator("#name-sheet");
  const nameInput = sheet.getByLabel("Your name");
  await nameInput.focus();
  const screenHeight = await page.evaluate(() => window.innerHeight);
  await expect.poll(async () => (await edgesOf(sheet)).bottom).toBeCloseTo(screenHeight, -1);

  await setKeyboard(page, KEYBOARD);
  const keyboardTop = screenHeight - KEYBOARD;
  await expect.poll(async () => (await edgesOf(sheet)).bottom).toBeCloseTo(keyboardTop, -1);
  expect((await edgesOf(nameInput)).bottom).toBeLessThanOrEqual(keyboardTop);
  expect((await edgesOf(sheet)).top).toBeGreaterThanOrEqual(0);

  await setKeyboard(page, 0);
  await expect.poll(async () => (await edgesOf(sheet)).bottom).toBeCloseTo(screenHeight, -1);
  await context.close();
});
