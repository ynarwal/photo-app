import { distinct } from "./worker";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PHOTOS = 5;

test("stepping through photos never shows the centre image blank", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'blank-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Blank party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-19");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = Array.from({ length: PHOTOS }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(PHOTOS);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);

  await page.evaluate(() => {
    const w = window as unknown as { blankFrames: number; sampling: boolean };
    w.blankFrames = 0;
    w.sampling = true;
    const sample = () => {
      const full = document.getElementById("full") as HTMLImageElement;
      const isVisible = !document.getElementById("slide-full")!.classList.contains("loading");
      if (isVisible && full.naturalWidth === 0) w.blankFrames++;
      if (w.sampling) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });

  for (let i = 0; i < PHOTOS - 1; i++) {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#position")).toHaveText(`${i + 2} of ${PHOTOS}`);
    await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);
    expect(await page.locator("#full").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }

  const blank = await page.evaluate(() => {
    const w = window as unknown as { blankFrames: number; sampling: boolean };
    w.sampling = false;
    return w.blankFrames;
  });
  expect(blank).toBe(0);
});
