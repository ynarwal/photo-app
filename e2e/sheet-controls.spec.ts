import { createHash, randomBytes } from "node:crypto";
import { joinAs } from "./join";
import { expect, test } from "./test";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const EMAIL = `sheet-controls-${RUN}@example.com`;

function makeEvent(): { id: number; path: string } {
  const token = randomBytes(16).toString("hex");
  const out = runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled, plan) VALUES ('${EMAIL}', 'Sheet controls', '2027-01-15', '${token}', ${Date.now()}, 1, 'guests_25') RETURNING id`,
  );
  return { id: JSON.parse(out)[0].results[0].id, path: `/e/${token}` };
}

test("the X on the selfie sheet closes it", async ({ page }) => {
  await page.goto(makeEvent().path);
  await joinAs(page, "Ana");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  const sheet = page.locator("#selfie-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
});

test("the Tab key reaches Start slideshow in the slideshow sheet, and stays in the sheet", async ({ page, context }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${EMAIL}', ${Date.now() + 3600_000})`);
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  await page.goto(`/host/events/${makeEvent().id}`);
  await page.locator('[data-sheet="slideshow-sheet"]').first().click();
  const sheet = page.locator("#slideshow-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Tab");
  await expect(sheet.locator("#slideshow")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(sheet.getByRole("button", { name: "Close" })).toBeFocused();
});

test("a tap that just misses a button keeps the sheet open, and a tap on the dimmed page closes it", async ({ page, context }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${EMAIL}', ${Date.now() + 3600_000})`);
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  await page.goto(`/host/events/${makeEvent().id}`);
  await page.locator('[data-sheet="slideshow-sheet"]').first().click();
  const sheet = page.locator("#slideshow-sheet");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  const besideTheContent = { x: box.x + 4, y: box.y + box.height / 2 };
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, besideTheContent);
  expect(hit).toBe("slideshow-sheet");
  await page.mouse.click(besideTheContent.x, besideTheContent.y);
  await expect(sheet).toBeVisible();
  await page.mouse.click(box.x + box.width / 2, box.y / 2);
  await expect(sheet).toBeHidden();
});
