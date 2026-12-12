import { distinct } from "./worker";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("holding a photo for half a second starts selecting it; a tap still opens it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'hold-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Hold party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Hana");
  const files = [1, 2].map((n) => ({ name: `h${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(2);

  const touch = (type: string, index: number) =>
    page.locator("button.open").nth(index).evaluate((el, type) => {
      const t = new Touch({ identifier: 1, target: el, clientX: 10, clientY: 10 });
      const list = type === "touchend" ? [] : [t];
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: [t] }));
    }, type);

  await touch("touchstart", 0);
  await page.waitForTimeout(700);
  await touch("touchend", 0);
  await page.locator("button.open").nth(0).dispatchEvent("click");
  await expect(page.locator("#selected-count")).toHaveText("1 selected");
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#viewer")).not.toBeVisible();

  await page.locator("#select-cancel").click();
  await touch("touchstart", 1);
  await page.waitForTimeout(100);
  await touch("touchend", 1);
  await page.locator("button.open").nth(1).click();
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("#viewer")).toBeVisible();
});

test("guests select two photos and download them as a zip",async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'select-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Select party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = [1, 2, 3].map((n) => ({ name: `p${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(3);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.locator("#selected-count")).toHaveText("0 selected");
  await expect(page.locator("#add")).not.toBeVisible();
  await expect(page.locator("#select-toggle")).toBeHidden();
  await expect(page.getByRole("button", { name: "Cancel selection" })).toBeVisible();
  await expect(page.locator("#selected-download")).toBeDisabled();
  await page.setViewportSize({ width: 360, height: 780 });
  for (const item of await page.locator("#selectbar > :visible").all()) {
    const box = await item.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(48);
  }
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("button.open .check").nth(0)).toBeVisible();
  await page.locator("button.open").nth(0).click();
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("button.open").nth(1)).toHaveAttribute("aria-pressed", "false");
  await page.locator("button.open").nth(1).click();
  await expect(page.locator("#selected-count")).toHaveText("2 selected");
  await expect(page.getByRole("button", { name: "Download 2" })).toBeEnabled();
  await expect(page.locator("#selected-download")).toHaveText("Download 2");
  await expect(page.locator("#viewer")).not.toBeVisible();

  await page.locator("#select-all").click();
  await expect(page.locator("#selected-count")).toHaveText("3 selected");
  await expect(page.locator("#selected-download")).toHaveText("Download 3");
  await expect(page.locator("#select-all")).toHaveText("Deselect all");
  await page.locator("#select-all").click();
  await expect(page.locator("#selected-count")).toHaveText("0 selected");
  await expect(page.locator("#selected-download")).toBeDisabled();
  await expect(page.locator("#selected-download")).toHaveText("Download");
  await page.locator("button.open").nth(0).click();
  await page.locator("#select-cancel").click();
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("figure.selected")).toHaveCount(0);
  expect(pageErrors).toEqual([]);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").nth(0).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("figure.selected")).toHaveCount(0);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").nth(0).click();
  await page.locator("button.open").nth(1).click();

  const download = page.waitForEvent("download");
  await page.locator("#selected-download").click();
  const zip = await download;
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
  const buf = readFileSync(await zip.path());
  expect(buf.readUInt16LE(buf.length - 22 + 10)).toBe(2);
});

test("the host selects three photos and deletes them after one confirmation", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'bulkdel-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Bulk delete ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  const files = [1, 2, 3, 4].map((n) => ({ name: `d${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(4);
  await expect(page.locator(".uploading")).toHaveCount(0);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.locator("#selected-delete")).toBeHidden();
  for (const n of [0, 1, 2]) await page.locator("button.open").nth(n).click();
  await expect(page.locator("#selected-delete")).toBeVisible();
  await page.locator("#selected-delete").click();
  await expect(page.locator("#bulk-delete-title")).toHaveText("Delete 3 photos? This can’t be undone.");
  await page.locator("#bulk-delete-confirm").click();

  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#selectbar")).toBeHidden();
  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(1);
});
