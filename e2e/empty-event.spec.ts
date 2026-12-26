import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("an empty event hides dead controls and points at the shutter until the first photo", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'empty-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Empty party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await host.goto(new URL(link).pathname);
  await expect(host.locator("#empty")).toBeVisible();
  await expect(host.getByRole("button", { name: "Share link" })).toBeVisible();
  await host.getByRole("button", { name: "Show QR code" }).click();
  const qrSheet = host.getByRole("dialog", { name: "QR code" });
  await expect(qrSheet.getByRole("img")).toBeVisible();
  await qrSheet.getByRole("button", { name: "Close" }).click();
  await expect(qrSheet).toBeHidden();

  await page.goto(new URL(link).pathname);
  await expect(page.locator("#empty")).toBeVisible();
  await expect(page.locator("#host-share")).toHaveCount(0);
  const box = await page.locator("#empty").boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y).toBeGreaterThan(viewport.height / 3);
  expect(box!.y + box!.height).toBeLessThan(viewport.height);
  await expect(page.locator("#empty h2")).toHaveText("No photos yet");
  // A new event is free, so it has no Guestbook tab, and with no photos there are no tabs to show.
  await expect(page.locator("#tabs")).toBeHidden();
  await expect(page.locator("#filter-btn")).toBeHidden();
  await expect(page.locator("#select-toggle")).toBeHidden();
  await expect(page.locator("#download-all")).toBeHidden();

  await joinAs(page, "Zed");
  await page.locator("#pick").setInputFiles([{ name: "z.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(page.locator("#empty")).toBeHidden();
  await expect(page.locator("#tabs")).toBeVisible();
  await expect(page.locator("#filter-btn")).toBeVisible();
  await expect(page.locator("#select-toggle")).toBeVisible();
  await expect(page.locator("#download-all")).toBeVisible();
});
