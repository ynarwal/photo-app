import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { joinAs } from "./join";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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

async function addPhoto(guest: Page, path: string, who: string) {
  await guest.goto(path);
  if (!(await guest.evaluate(() => document.cookie.includes("guest_name=")))) {
    await joinAs(guest, who);
  }
  const before = await guest.locator("button.open").count();
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(guest.locator("button.open")).toHaveCount(before + 1);
}

test("slideshow shows photos, picks up new uploads and never shows another event", async ({ browser, page }) => {
  test.setTimeout(90_000); // the slideshow polls for new photos every 20s
  const ana = await signedInHost(browser, `show-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `show-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Show A ${RUN}`);
  const benPath = await createEvent(ben, `Show B ${RUN}`);
  await addPhoto(page, benPath, "Bruno");
  await page.context().clearCookies();
  await addPhoto(page, anaPath, "Alma");

  await ana.goto("/host");
  await ana.locator("a.row", { hasText: `Show A ${RUN}` }).click();
  await ana.getByRole("link", { name: "Start slideshow" }).click();
  await expect(ana).toHaveURL(`${anaPath}/slideshow`);

  const photoUrl = new RegExp(`^${anaPath}/photos/[0-9a-f-]{36}/original$`);
  const shown = ana.locator("#stage img.on");
  await expect(shown).toHaveAttribute("src", photoUrl);
  const first = await shown.getAttribute("src");

  await addPhoto(page, anaPath, "Alma");
  await expect(async () => {
    expect(await shown.getAttribute("src")).not.toBe(first);
  }).toPass({ timeout: 60000 });
  await expect(shown).toHaveAttribute("src", photoUrl);
  expect(await ana.content()).not.toContain(benPath);

  const guest = await page.request.get(`${anaPath}/slideshow/photos`);
  expect(((await guest.json()) as { ids: string[] }).ids).toHaveLength(2);
  const other = await page.request.get(`${benPath}/slideshow/photos`);
  expect(((await other.json()) as { ids: string[] }).ids).toHaveLength(1);
});
