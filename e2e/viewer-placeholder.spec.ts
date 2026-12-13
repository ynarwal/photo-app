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

test("the viewer placeholder has the photo's shape before the display copy loads", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'shape-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Shape party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-18");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  runSql(`UPDATE photos SET width = 4000, height = 2000 WHERE event_id = (SELECT id FROM events WHERE name = '${name}')`);

  await page.route("**/photos/*/display", () => {});
  await page.reload();
  const tile = page.locator("button.open").first();
  await expect(tile).toHaveAttribute("data-w", "4000");
  await expect(tile).toHaveAttribute("data-h", "2000");
  await tile.click();
  await expect(page.locator("#viewer")).toBeVisible();

  await expect(page.locator("#slide-full")).toHaveClass(/loading/);
  const box = (await page.locator("#placeholder").boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(2, 1);
});
