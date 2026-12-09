import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests open photos full size, step through them and download", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `viewer-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Viewer party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "b.png", mimeType: "image/png", buffer: PNG },
  ]);
  await expect(page.locator("button.open")).toHaveCount(2);
  await page.setViewportSize({ width: 360, height: 640 });
  const tile = await page.locator("button.open img").first().boundingBox();
  expect(Math.abs(tile!.width - tile!.height)).toBeLessThan(1);
  expect(tile!.width).toBeLessThan(120);

  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  const first = await page.locator("#full").getAttribute("src");
  await page.locator("#next").click();
  expect(await page.locator("#full").getAttribute("src")).not.toBe(first);
  await page.locator("#prev").click();
  expect(await page.locator("#full").getAttribute("src")).toBe(first);

  const swipe = (dx: number, dy: number) =>
    page.locator("#stage").evaluate(
      (el, [x, y]) => {
        const fire = (type: string, cx: number, cy: number) =>
          el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: cx, clientY: cy, pointerType: "touch" }));
        fire("pointerdown", 200, 200);
        fire("pointerup", 200 + x, 200 + y);
      },
      [dx, dy],
    );
  await swipe(-120, 5);
  expect(await page.locator("#full").getAttribute("src")).not.toBe(first);
  await swipe(120, 5);
  expect(await page.locator("#full").getAttribute("src")).toBe(first);
  await swipe(5, 150);
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("button.open").first()).toBeFocused();
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();

  await page.keyboard.press("ArrowRight");
  expect(await page.locator("#full").getAttribute("src")).not.toBe(first);
  await page.keyboard.press("ArrowLeft");
  expect(await page.locator("#full").getAttribute("src")).toBe(first);
  await page.keyboard.press("Escape");
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("button.open").first()).toBeFocused();
  await page.locator("button.open").first().click();

  await page.locator("#download").focus();
  await page.locator("#download").blur();
  await expect(page.locator("#viewer-bar")).toBeHidden({ timeout: 6000 });
  await page.locator("#stage").click();
  await expect(page.locator("#viewer-bar")).toBeVisible();

  await expect(page.locator("#who")).toHaveText("Cleo");
  await expect(page.locator("#download")).toHaveAttribute("href", /\/original\?download=1$/);
  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test("host deletes a photo after confirming; guests have no delete button", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `deleter-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Delete party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-16");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("#delete")).toBeHidden();

  await context.addCookies([{ name: "guest_name", value: "Host", url: BASE_URL }]);
  await host.goto(path);
  await expect(host.locator("button.open")).toHaveCount(1);
  await host.locator("button.open").click();
  await host.locator("#delete").click();
  await expect(host.locator("#delete-sheet")).toBeVisible();
  await host.locator("#delete-cancel").click();
  await expect(host.locator("#delete-sheet")).toBeHidden();
  await expect(host.locator("button.open")).toHaveCount(1);
  await host.locator("#delete").click();
  await host.locator("#delete-confirm").click();
  await expect(host.locator("#viewer")).toBeHidden();
  await expect(host.locator("button.open")).toHaveCount(0);
  await host.reload();
  await expect(host.locator("button.open")).toHaveCount(0);
});

test("host revokes a link after confirming; the old link 404s and the new one shows", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `revoker-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Revoke party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const card = host.locator("section.event");
  const oldLink = await card.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);

  host.once("dialog", (d) => d.dismiss());
  await card.getByRole("button", { name: "Revoke link" }).click();
  await expect(card.locator(".link")).toHaveAttribute("data-link", oldLink);

  host.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Revoke link" }).click();
  await expect(card.locator(".link")).not.toHaveAttribute("data-link", oldLink);
  const newLink = await card.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await expect(card.locator(".qr svg")).toBeVisible();

  expect((await page.request.get(new URL(oldLink).pathname)).status()).toBe(404);
  expect((await page.request.get(new URL(newLink).pathname)).status()).toBe(200);
});

test("host sees the expiry date and extends the event once", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `expiry-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Expiry party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const card = host.locator("section.event");
  const extend = card.getByRole("button", { name: "Extend by 90 days" });
  const before = await card.locator("p.when").textContent();
  await extend.click();
  await expect(extend).toHaveCount(0);
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  expect(await card.locator("p.when").textContent()).not.toBe(before);
});

test("event header stays visible while scrolling and the count updates", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `header-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Header party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByLabel("Your name").fill("Cleo");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#counter")).toHaveText("000");
  const files = Array.from({ length: 24 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: PNG }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(24);
  await expect(page.locator("#counter")).toHaveText("024");

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(page.locator("#top")).toBeInViewport();
  await expect(page.locator("#top h1")).toHaveText(name);
  await expect(page.locator("#counter")).toHaveText("024");
});

test("host turns on photos I am in and it stays after reload", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `faces-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Faces party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-19");
  await host.getByRole("button", { name: "Create event" }).click();
  const box = host.getByLabel("Let guests find photos they're in");
  await expect(box).not.toBeChecked();
  await expect(host.getByText("Only guests who opt in later will be matched")).toBeVisible();
  const saved = host.waitForEvent("load");
  await box.check();
  await saved;
  await host.reload();
  await expect(host.getByLabel("Let guests find photos they're in")).toBeChecked();
});

test("photos I am in switch sits on one row with its label and saves on flip", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'switch-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Switch party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-20");
  await host.getByRole("button", { name: "Create event" }).click();
  const toggle = host.getByRole("switch", { name: "Let guests find photos they're in" });
  const [t, l] = [await toggle.boundingBox(), await host.locator(".switch-row span").first().boundingBox()];
  expect(t!.width).toBeLessThan(60);
  expect(Math.abs(t!.y + t!.height / 2 - (l!.y + l!.height / 2))).toBeLessThan(6);
  const saved = host.waitForEvent("load");
  await toggle.click();
  await saved;
  await host.reload();
  await expect(host.getByRole("switch", { name: "Let guests find photos they're in" })).toBeChecked();
});
