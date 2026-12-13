import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the focus ring on a grid tile is drawn inside the tile", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'ring-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await hostContext.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Ring party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "r.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  const tile = page.locator("#grid button.open").first();
  await expect(tile).toHaveCount(1);
  await page.reload();

  await page.keyboard.press("Tab");
  await tile.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tile).toBeFocused();
  const offset = await tile.evaluate((el) => parseFloat(getComputedStyle(el).outlineOffset));
  expect(offset).toBeLessThan(0);
});
