import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${expiresAt})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function createEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

test("one host cannot open another host's event page", async ({ browser, page }) => {
  const ana = await signedInHost(browser, `page-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `page-ben-${RUN}@example.com`);
  await createEvent(ana, `Page A ${RUN}`);
  const anaPage = new URL(ana.url()).pathname;
  expect(anaPage).toMatch(/^\/host\/events\/\d+$/);
  await expect(ana.getByRole("link", { name: "Open event" })).toBeVisible();

  const unknown = await ben.request.get("/host/events/99999999");
  const foreign = await ben.request.get(anaPage);
  expect(foreign.status()).toBe(404);
  expect(await foreign.text()).toBe(await unknown.text());
  expect((await page.goto(anaPage))?.status()).toBe(404);
});

test("each event is visible only through its own link", async ({ browser, page }) => {
  const wedding = `Ana's wedding ${RUN}`;
  const trip = `Ben's trip ${RUN}`;
  const ana = await signedInHost(browser, `ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `ben-${RUN}@example.com`);
  const weddingPath = await createEvent(ana, wedding);
  await createEvent(ben, trip);

  await page.goto(weddingPath);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: wedding })).toBeVisible();
  await expect(page.getByText(trip)).toHaveCount(0);

  await ana.goto("/host");
  await expect(ana.getByText(trip)).toHaveCount(0);

  const guessed = await page.goto(`/e/${randomBytes(16).toString("hex")}`);
  expect(guessed?.status()).toBe(404);
  const malformed = await page.goto("/e/not-a-token");
  expect(malformed?.status()).toBe(404);
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("an event's zip holds only its own photos", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `zip-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `zip-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Zip A ${RUN}`);
  const benPath = await createEvent(ben, `Zip B ${RUN}`);

  for (const [path, who] of [[anaPath, "Alma"], [benPath, "Bruno"]] as const) {
    await page.context().clearCookies();
    await page.goto(path);
    await page.getByLabel("Your name").fill(who);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
    await expect(page.locator("button.open")).toHaveCount(1);
  }

  const zip = async (path: string) => Buffer.from(await (await request.get(`${path}/photos.zip`)).body());
  const anaZip = await zip(anaPath);
  const benZip = await zip(benPath);
  expect(anaZip.includes("alma-")).toBe(true);
  expect(anaZip.includes("bruno-")).toBe(false);
  expect(benZip.includes("bruno-")).toBe(true);
  expect(benZip.includes("alma-")).toBe(false);

  await page.goto(anaPath);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download all" }).click();
  expect((await download).suggestedFilename()).toBe(`zip-a-${RUN}.zip`);
});
