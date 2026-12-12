import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a photo link opens the viewer on that photo", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'plink-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Photo link ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const id = (await page.locator("button.open").first().getAttribute("data-id"))!;

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator("button.open").first().click();
  await page.getByRole("button", { name: "Copy link to photo" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${BASE_URL}${path}#photo-${id}`);

  await page.goto("about:blank");
  await page.goto(copied);
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Cleo");

  await page.goto("about:blank");
  await page.goto(`${path}#photo-${randomBytes(16).toString("hex")}`);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#viewer")).not.toBeVisible();
});
