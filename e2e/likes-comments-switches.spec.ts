import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function createEvent(browser: Browser) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'switches-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Quiet party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  return { host, path: new URL(link).pathname };
}

test("a host turns likes and comments off, and guests get a viewer without them", async ({ browser, page }) => {
  const { host, path } = await createEvent(browser);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("#grid button.open")).toHaveCount(2);

  await goToHostPage(host, "Settings");
  const row = host.locator('[data-sheet="reactions-sheet"]');
  for (const [name, value] of [["Comments", "Likes only"], ["Likes", "Off"]] as const) {
    await expect(async () => {
      if (!(await host.locator("#reactions-sheet").isVisible())) await row.click();
      await expect(host.locator("#reactions-sheet")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await host.getByRole("switch", { name, exact: true }).uncheck();
    await expect(row).toContainText(value);
  }

  await page.reload();
  await page.locator("#grid button.open").first().click();
  const viewer = page.locator("#viewer");
  await expect(viewer.getByRole("link", { name: "Download" })).toBeVisible();
  await expect(page.locator("#like-full")).toHaveCount(0);
  await expect(page.locator("#comments-btn")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#position")).toContainText("2");
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#grid button.open").first().click();
  await expect(viewer.getByRole("link", { name: "Download" })).toBeVisible();
  const stage = await page.locator("#stage").boundingBox();
  const bar = await page.locator("#viewer-bar").boundingBox();
  expect(stage?.width).toBe(1280);
  expect(bar?.width).toBe(1280);
});
