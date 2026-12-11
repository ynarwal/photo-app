import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests select two photos and download them as a zip", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'select-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Select party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = [1, 2, 3].map((n) => ({ name: `p${n}.png`, mimeType: "image/png", buffer: PNG }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(3);

  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.locator("#selected-count")).toHaveText("0 selected");
  await expect(page.locator("#add")).not.toBeVisible();
  await expect(page.locator("#select-toggle")).toHaveText("Cancel");
  await expect(page.locator("#selected-download")).toBeDisabled();
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("button.open .check").nth(0)).toBeVisible();
  await page.locator("button.open").nth(0).click();
  await expect(page.locator("button.open").nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("button.open").nth(1)).toHaveAttribute("aria-pressed", "false");
  await page.locator("button.open").nth(1).click();
  await expect(page.locator("#selected-count")).toHaveText("2 selected");
  await expect(page.locator("#viewer")).not.toBeVisible();

  await page.locator("#select-all").click();
  await expect(page.locator("#selected-count")).toHaveText("3 selected");
  await expect(page.locator("#select-all")).toHaveText("Deselect all");
  await page.locator("#select-all").click();
  await expect(page.locator("#selected-count")).toHaveText("0 selected");
  await expect(page.locator("#selected-download")).toBeDisabled();
  await page.locator("button.open").nth(0).click();
  await page.locator("#select-cancel").click();
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("figure.selected")).toHaveCount(0);

  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").nth(0).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#selectbar")).toBeHidden();
  await expect(page.locator("figure.selected")).toHaveCount(0);

  await page.getByRole("button", { name: "Menu" }).click();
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
