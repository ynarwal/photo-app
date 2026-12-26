import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { BASE_URL, runSql, TODAY } from "./worker";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const VOID_RED = "rgb(243, 126, 97)";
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
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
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
  await page.locator("#name-sheet").getByRole("button", { name: "Choose photos" }).click();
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
  await page.locator("#name-sheet").getByRole("button", { name: "Choose photos" }).click();
  await first;
  // Closing the sheet steps back off its history entry; a navigation started before that lands would be cancelled.
  await page.waitForFunction(() => !history.state?.sheet);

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
  await page.locator("#name-sheet").getByRole("button", { name: "Choose photos" }).click();
  await chooser;

  await expect(page.locator("#me")).toHaveAttribute("aria-label", "Change your name, now Cleo");
  await expect(page.locator("#me-initial")).toHaveText("C");
  await page.locator("#me").click();
  const sheet = page.locator("#me-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading")).toBeVisible();
  const box = await sheet.boundingBox();
  expect(box!.y + box!.height).toBeGreaterThan(VIEWPORT.height - 1);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.locator("#me")).toBeFocused();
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
  await page.locator("#name-sheet").getByRole("button", { name: "Choose photos" }).click();
  await (await chooserPromise).setFiles([FILE]);

  const sheet = page.locator("#upload-sheet");
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(1);
  await expect(sheet).toBeHidden();
  await page.locator(".uploading button.local").click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("#unsent-reason")).toContainText("boom");
  await expect(sheet.locator("#unsent-reason")).toHaveClass(/failed/);
  // Danger text follows the theme; this is its dark-theme colour.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(sheet.locator("#unsent-reason")).toHaveCSS("color", VOID_RED);
  await page.emulateMedia({ colorScheme: "light" });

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

test("at 1280px your name and Download all sit in the band, and your name opens the name sheet", async ({ browser, page }) => {
  const link = await newEventLink(browser, "band-actions");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(link);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([FILE]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#menu-btn")).toHaveCount(0);

  const band = (await page.locator("#top").boundingBox())!;
  const me = (await page.locator("#me").boundingBox())!;
  const download = (await page.locator("#download-all").boundingBox())!;
  for (const box of [me, download]) {
    expect(box.y).toBeGreaterThanOrEqual(band.y);
    expect(box.y + box.height).toBeLessThanOrEqual(band.y + band.height);
  }
  expect(download.x + download.width).toBeLessThanOrEqual(me.x);

  await page.locator("#me").click();
  await expect(page.locator("#me-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#me")).toBeFocused();
});

test("on a phone your name and Download all flank the shutter, and Select is its own button", async ({ browser, page }) => {
  const link = await newEventLink(browser, "phone-actions");
  await page.goto(link);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([FILE]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#select-toggle")).toBeVisible();

  const shutter = (await page.locator("#add").boundingBox())!;
  const me = (await page.locator("#me").boundingBox())!;
  const download = (await page.locator("#download-all").boundingBox())!;
  const shutterMid = shutter.y + shutter.height / 2;
  for (const box of [me, download]) expect(Math.abs(box.y + box.height / 2 - shutterMid)).toBeLessThan(4);
  expect(me.x + me.width).toBeLessThanOrEqual(shutter.x);
  expect(download.x).toBeGreaterThanOrEqual(shutter.x + shutter.width);

});

test("on a wide screen the delete photos sheet gets a close button, hidden on a phone, and the filter sheet has one everywhere", async ({ browser, page }) => {
  const link = await newEventLink(browser, "wide-x");
  await page.goto(link);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([FILE]);
  await expect(page.locator("button.open")).toHaveCount(1);
  const phone = page.viewportSize()!;
  await page.locator("#select-toggle").click();
  await page.locator("button.open").click();
  await page.locator("#selected-delete").click();
  const sheet = page.locator("#bulk-delete-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".sheet-x")).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(sheet.locator(".sheet-x")).toBeVisible();
  await sheet.locator(".sheet-x").click();
  await expect(sheet).toBeHidden();
  await page.locator("#select-cancel").click();

  const filters = page.locator("#filter-sheet");
  for (const size of [phone, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await page.locator("#filter-btn").click();
    await expect(filters.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
    await filters.getByRole("button", { name: "Close" }).click();
    await expect(filters).toBeHidden();
  }
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [VIEWPORT.width, 1280]) {
    test(`your name and Download all are readable in ${scheme} mode at ${width}px`, async ({ browser, page }) => {
      const link = await newEventLink(browser, `actions-${scheme}-${width}`);
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto(link);
      await joinAs(page, "Cleo");
      await page.locator("#pick").setInputFiles([FILE]);
      await expect(page.locator("button.open")).toHaveCount(1);
      await page.reload();
      const ground = page.locator(width >= 900 ? "#top" : "#bar");
      const groundBackground = await ground.evaluate((el) => getComputedStyle(el).backgroundColor);
      for (const label of ["Cleo", "Download all"]) {
        const item = page.locator("#top .actions .action-label", { hasText: label });
        await expect(item).toBeVisible();
        expect(await item.evaluate((el) => getComputedStyle(el).color)).not.toBe(groundBackground);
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

test("closing a sheet or the host's note by keyboard leaves focus where the guest was", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: `Focus ${RUN}`, photos: 2, settings: "welcome_note = 'Hello all'" });
  await page.goto(path);
  for (const [opener, sheet] of [["#filter-btn", "#filter-sheet"], ["#download-all", "#download-sheet"]] as const) {
    await page.locator(opener).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(sheet)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(sheet)).toBeHidden();
    await expect(page.locator(opener)).toBeFocused();
    await page.waitForFunction(() => !history.state?.sheet);
  }

  await page.getByRole("button", { name: "Got it" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#grid button.open").first()).toBeFocused();
});
