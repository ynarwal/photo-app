import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

// Leaves the host on the event's Share page, and gives back the event's path.
async function lockedEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  // A password comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${path.split("/").pop()}'`);
  await host.reload();

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Who can join/ }).click();
  await host.getByRole("switch", { name: "Password protect this event" }).check();
  await host.getByLabel("Password", { exact: true }).fill("hunter22");
  await host.getByRole("button", { name: "Save password" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");
  await expect(host.getByRole("switch", { name: "Password protect this event" })).toBeChecked();
  await host.keyboard.press("Escape");
  await goToHostPage(host, "Share");
  await expect(host.getByText("Guests will also need the password")).toBeVisible();
  return path;
}

test("a guest is blocked by an event password until they enter it", async ({ browser, page }) => {
  const host = await signedInHost(browser, `pw-${RUN}@example.com`);
  const path = await lockedEvent(host, `Secret party ${RUN}`);

  await page.goto(path);
  const field = page.getByLabel("Password");
  await expect(field).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  for (const el of [field, page.getByRole("button", { name: "Continue" })]) {
    const box = (await el.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(VIEWPORT.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(VIEWPORT.width);

  await field.fill("wrong-one");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("wrong");
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription("That password is wrong. Try again.");

  await page.getByLabel("Password").fill("hunter22");
  await page.getByRole("button", { name: "Continue" }).click();
  // The shutter does nothing until the event page's scripts run, so wait for the redirect to finish loading.
  await page.waitForURL((url) => url.pathname === path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);

  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(1);
});

test("a screen that opens the slideshow of a password event is asked for the password, then shows the slideshow", async ({ browser, page }) => {
  const host = await signedInHost(browser, `pw-screen-${RUN}@example.com`);
  const path = await lockedEvent(host, `Big screen ${RUN}`);
  await host.getByRole("button", { name: "Slideshow", exact: true }).click();
  await expect(host.locator("#slideshow-sheet")).toContainText("The venue screen will ask for the event’s password first.");

  await page.goto(`${path}/slideshow`);
  await page.getByLabel("Password").fill("wrong-one");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("wrong");
  await page.getByLabel("Password").fill("hunter22");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL((url) => url.pathname === `${path}/slideshow`);
  await expect(page.getByText("Be the first to add a photo")).toBeVisible();
});
