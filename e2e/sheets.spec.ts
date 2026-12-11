import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";
import { BASE_URL, runSql } from "./worker";
import { joinAs } from "./join";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const VOID_RED = "rgb(229, 72, 77)";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const FILE = { name: "a.png", mimeType: "image/png", buffer: PNG };

test.use({ viewport: VIEWPORT });

async function newEventLink(browser: Browser, label: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'sheets-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sheets ${label} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await context.close();
  return new URL(link).pathname;
}

test("a first-time guest gives a name in a sheet, then the picker opens and the photo lands in the grid", async ({ browser, page }) => {
  const link = await newEventLink(browser, "first");
  await page.route("**/photos", async (route) => {
    if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await page.goto(link);
  await expect(page.locator("#name-sheet")).toBeHidden();

  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  await expect(page.locator("#name-sheet")).toBeVisible();
  const sheetBox = await page.locator("#name-sheet").boundingBox();
  expect(sheetBox!.y + sheetBox!.height).toBeGreaterThan(VIEWPORT.height - 1);
  await page.locator("#name-sheet").getByLabel("Your name").fill("Cleo");
  await page.locator("#name-sheet").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#name-sheet")).toBeHidden();
  await (await chooserPromise).setFiles([FILE]);

  const tile = page.locator(".uploading");
  await expect(tile).toHaveCount(1);
  await expect(tile.locator("img")).toHaveCSS("opacity", "1");
  await expect(tile.getByRole("img", { name: "Uploading" })).toBeVisible();
  await expect(page.locator("#grid > *").first()).toHaveClass(/uploading/);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator(".uploading")).toHaveCount(0);
  await expect(page.locator("figure.arrived")).toHaveCSS("opacity", "1");
  await expect(page.locator("#counter")).toHaveText("001");
});

test("a returning guest goes straight to the picker", async ({ browser, page }) => {
  const link = await newEventLink(browser, "return");
  await page.goto(link);
  const first = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  await page.locator("#name-sheet").getByLabel("Your name").fill("Cleo");
  await page.locator("#name-sheet").getByRole("button", { name: "Save" }).click();
  await first;

  await page.goto(link);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  await chooser;
  await expect(page.locator("#name-sheet")).toBeHidden();
});

test("the change-name sheet is a bottom sheet with a heading, and Escape returns focus to the trigger", async ({ browser, page }) => {
  const link = await newEventLink(browser, "rename");
  await page.goto(link);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  await page.locator("#name-sheet").getByLabel("Your name").fill("Cleo");
  await page.locator("#name-sheet").getByRole("button", { name: "Save" }).click();
  await chooser;

  await page.locator("#menu-btn").click();
  await expect(page.locator("#me")).toHaveText("Change your name");
  await page.locator("#me").click();
  const sheet = page.locator("#me-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading")).toBeVisible();
  const box = await sheet.boundingBox();
  expect(box!.y + box!.height).toBeGreaterThan(VIEWPORT.height - 1);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.locator("#menu-btn")).toBeFocused();
});

test("a failed upload shows a red message on its tile and can be retried", async ({ browser, page }) => {
  const link = await newEventLink(browser, "fail");
  let failNext = true;
  await page.route("**/photos", async (route) => {
    if (route.request().method() === "POST" && failNext) {
      failNext = false;
      await route.fulfill({ status: 400, body: "boom" });
      return;
    }
    await route.continue();
  });
  await page.goto(link);
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  await page.locator("#name-sheet").getByLabel("Your name").fill("Cleo");
  await page.locator("#name-sheet").getByRole("button", { name: "Save" }).click();
  await (await chooserPromise).setFiles([FILE]);

  const sheet = page.locator("#upload-sheet");
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(1);
  await expect(sheet).toBeHidden();
  await page.locator(".uploading button.local").click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("#unsent-reason")).toContainText("boom");
  await expect(sheet.locator("#unsent-reason")).toHaveCSS("color", VOID_RED);

  await sheet.getByRole("button", { name: "Retry" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#counter")).toHaveText("001");
});

test("keyboard users open and close the sheet and focus returns to the shutter", async ({ browser, page }) => {
  const link = await newEventLink(browser, "keys");
  await page.goto(link);
  const shutter = page.getByRole("button", { name: "Add photos" });
  await shutter.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#name-sheet")).toBeVisible();

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#name-sheet"))).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(page.locator("#name-sheet")).toBeHidden();
  await expect(shutter).toBeFocused();
});

test("on a wide screen the name sheet is a centred dialog that Escape closes", async ({ browser, page }) => {
  const link = await newEventLink(browser, "wide");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(link);
  const shutter = page.getByRole("button", { name: "Add photos" });
  await shutter.click();
  const sheet = page.locator("#name-sheet");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(448);
  expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y + box.height / 2 - 400)).toBeLessThanOrEqual(1);
  await expect(sheet).toHaveCSS("border-bottom-left-radius", "20px");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(shutter).toBeFocused();
});

test("at 1280px the menu is a dropdown under the Menu button with no Close button, and Esc or an outside tap closes it", async ({ browser, page }) => {
  const link = await newEventLink(browser, "dropdown");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(link);
  await joinAs(page, "Cleo");
  const menu = page.locator("#menu-sheet");
  const button = (await page.locator("#menu-btn").boundingBox())!;

  await page.locator("#menu-btn").click();
  const box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(box.y).toBeLessThan(button.y + button.height + 40);
  expect(Math.abs(box.x + box.width - (button.x + button.width))).toBeLessThan(2);
  await expect(menu.getByRole("button", { name: "Close" })).toHaveCount(0);
  await expect(menu.locator(".sheet-x")).toHaveCount(0);
  await expect(menu.getByRole("button", { name: "Change your name" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.locator("#menu-btn").click();
  await page.mouse.click(20, 400);
  await expect(menu).toBeHidden();
});

test("on a phone the menu is a bottom sheet and Select is its own button outside it", async ({ browser, page }) => {
  const link = await newEventLink(browser, "phone-menu");
  await page.goto(link);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([FILE]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#select-toggle")).toBeVisible();
  await expect(page.locator("#menu-sheet #select-toggle")).toHaveCount(0);

  await page.locator("#menu-btn").click();
  const menu = page.locator("#menu-sheet");
  const box = (await menu.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(VIEWPORT.height - 1);
  await expect(menu.getByRole("button", { name: "Close" })).toHaveCount(0);
  await expect(menu.getByText("Download all")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("on a wide screen the filter sheet gets a close button, hidden on a phone", async ({ browser, page }) => {
  const link = await newEventLink(browser, "wide-x");
  await page.goto(link);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([FILE]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("#filter-btn").click();
  const sheet = page.locator("#filter-sheet");
  await expect(sheet.locator(".sheet-x")).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(sheet.locator(".sheet-x")).toBeVisible();
  await sheet.locator(".sheet-x").click();
  await expect(sheet).toBeHidden();
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [VIEWPORT.width, 1280]) {
    test(`menu options are readable and inside the menu in ${scheme} mode at ${width}px`, async ({ browser, page }) => {
      const link = await newEventLink(browser, `menu-${scheme}-${width}`);
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto(link);
      await joinAs(page, "Cleo");
      await page.locator("#pick").setInputFiles([FILE]);
      await expect(page.locator("button.open")).toHaveCount(1);
      await page.reload();
      await page.locator("#menu-btn").click();
      const sheet = page.locator("#menu-sheet");
      const sheetBox = (await sheet.boundingBox())!;
      const sheetBackground = await sheet.evaluate((el) => getComputedStyle(el).backgroundColor);
      for (const name of ["Download all", "Change your name"]) {
        const item = sheet.getByText(name, { exact: true });
        await expect(item).toBeVisible();
        const color = await item.evaluate((el) => getComputedStyle(el).color);
        expect(color).not.toBe(sheetBackground);
        const box = (await item.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(sheetBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(sheetBox.x + sheetBox.width);
      }
    });
  }
}

test("tapping the dimmed page or swiping down closes the sheet",async ({ browser, page }) => {
  const link = await newEventLink(browser, "dismiss");
  await page.goto(link);
  const shutter = page.getByRole("button", { name: "Add photos" });
  await shutter.click();
  await expect(page.locator("#name-sheet")).toBeVisible();
  await page.mouse.click(VIEWPORT.width / 2, 20);
  await expect(page.locator("#name-sheet")).toBeHidden();
  await expect(shutter).toBeFocused();

  await shutter.click();
  await expect(page.locator("#name-sheet")).toBeVisible();
  await page.locator("#name-sheet").evaluate((el) => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientY: 500 }));
    el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientY: 620 }));
  });
  await expect(page.locator("#name-sheet")).toBeHidden();
});
