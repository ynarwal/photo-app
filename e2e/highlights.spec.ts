import { distinct } from "./worker";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a photo the host stars shows up under Highlights for guests", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'stars-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Star party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Highlights" })).toBeHidden();

  await host.goto(path);
  await expect(host.locator("#grid figure")).toHaveCount(2);
  await host.locator("#grid button.open").first().click();
  await expect(host.locator("#star-full")).toHaveAttribute("aria-pressed", "false");
  await host.getByRole("button", { name: "Highlight", exact: true }).click();
  await expect(host.locator("#star-full")).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("#highlight-note")).toHaveText("Added to Highlights. Everyone at the event can see these.");
  await host.keyboard.press("Escape");
  await expect(host.getByRole("button", { name: "Highlights" })).toBeVisible();

  await page.reload();
  await expect(page.locator("#grid button.star")).toHaveCount(0);
  await page.getByRole("button", { name: "Highlights" }).click();
  await expect(page.locator("#grid figure:not([hidden])")).toHaveCount(1);
  await expect(page.getByText("Highlights are photos picked by the host.")).toBeVisible();
  const note = (await page.locator("#highlights-note").boundingBox())!;
  const toolbar = (await page.locator("#toolbar").boundingBox())!;
  expect(note.x).toBe(toolbar.x);
});
