import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function createEvents(browser: Browser, names: string[]): Promise<string[]> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'unsent-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const paths: string[] = [];
  for (const name of names) {
    await host.goto("/host/new");
    await host.getByLabel("Event name").fill(name);
    await host.getByLabel("Date").fill("2027-01-15");
    await host.getByRole("button", { name: "Create event" }).click();
    const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
    paths.push(new URL(link).pathname);
  }
  return paths;
}

test("failed photos are still listed after a reload, can be retried or dismissed, and stay with their event", async ({ browser, page }) => {
  const [first, second] = await createEvents(browser, [`Unsent one ${RUN}`, `Unsent two ${RUN}`]);

  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.goto(first!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "b.png", mimeType: "image/png", buffer: PNG },
  ]);
  await expect(page.locator("#failed li")).toHaveCount(2);

  await page.unroute("**/photos");
  await page.reload();
  const list = page.locator("#failed li");
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("a.png");
  await expect(page.locator("#grid figure")).toHaveCount(0);

  await list.nth(1).getByRole("button", { name: "Dismiss" }).click();
  await expect(list).toHaveCount(1);
  await list.first().getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(list).toHaveCount(0);

  await page.reload();
  await expect(page.locator("#failed li")).toHaveCount(0);
  await expect(page.locator("#upload-sheet")).not.toBeVisible();

  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.locator("#pick").setInputFiles([{ name: "c.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#failed li")).toHaveCount(1);
  await page.goto(second!);
  await expect(page.locator("#failed li")).toHaveCount(0);
  await expect(page.locator("#upload-sheet")).not.toBeVisible();
});
