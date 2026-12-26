import { createHash, randomBytes } from "node:crypto";
import { expect, type Page, test } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql } from "./worker";
import { chooseFromMore } from "./viewer-more";

const RUN = randomBytes(3).toString("hex");
const PAST_BAR_HIDE_MS = 4_000;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function touchSwipe(page: Page, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  const box = (await page.locator("#stage").boundingBox())!;
  const x = box.x + box.width / 2 - dx / 2;
  const y = box.y + box.height / 2 - dy / 2;
  const STEPS = 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= STEPS; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / STEPS, y: y + (dy * i) / STEPS }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("with reduced motion the viewer opens and closes instantly and a swipe down still closes it", async ({ browser, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'reduced-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Reduced party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  const tile = page.locator("button.open").first();
  await page.evaluate(() => {
    (window as unknown as { animations: number }).animations = 0;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args: Parameters<Element["animate"]>) {
      (window as unknown as { animations: number }).animations++;
      return original.apply(this, args);
    };
  });
  await tile.click();
  await expect(page.locator("#viewer")).toBeVisible();
  await touchSwipe(page, 0, 200);
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(tile).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { animations: number }).animations)).toBe(0);
});

test("guests open photos full size, step through them and download", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `viewer-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Viewer party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.clock.install();
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("button.open")).toHaveCount(2);
  await page.setViewportSize({ width: 360, height: 640 });
  const tile = await page.locator("button.open img").first().boundingBox();
  expect(Math.abs(tile!.width - tile!.height)).toBeLessThan(1);
  expect(tile!.width).toBeLessThan(120);

  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#full")).toHaveAttribute("src", /\/photos\/[0-9a-f-]{36}\/display$/);
  const first = await page.locator("#full").getAttribute("src");
  await expect(page.locator("#next-img")).toHaveAttribute("src", /\/display$/);
  await page.keyboard.press("ArrowRight");
  expect(await page.locator("#full").getAttribute("src")).not.toBe(first);
  await page.keyboard.press("ArrowLeft");
  expect(await page.locator("#full").getAttribute("src")).toBe(first);

  // A scripted scroll stands in for the finger: synthesized touch gestures don't scroll the strip in headless Chromium.
  await page.locator("#stage").evaluate((el) => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
  await expect.poll(() => page.locator("#full").getAttribute("src")).not.toBe(first);
  await page.locator("#stage").evaluate((el) => el.scrollBy({ left: -el.clientWidth, behavior: "instant" }));
  await expect.poll(() => page.locator("#full").getAttribute("src")).toBe(first);
  // Let the strip's scroll-settle timer fire; a swipe that starts during it is dropped.
  await page.clock.runFor(500);
  await touchSwipe(page, 0, 200);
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

  // On a computer the bar has its own strip under the photo, so it stays.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#download").focus();
  await page.locator("#download").blur();
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await expect(page.locator("#viewer-bar")).toHaveCSS("opacity", "1");
  await page.locator("#stage").click();
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 640 });

  await expect(page.locator("#who")).toHaveText("Cleo");
  await expect(page.locator("#download")).toHaveAttribute("href", /\/original$/);
  const download = page.waitForEvent("download");
  await page.locator("#download").click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test("the viewer warms the display copy two photos ahead in the swipe direction", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'warm-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Warm party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-18");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(
    [1, 2, 3, 4].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) })),
  );
  await expect(page.locator("button.open")).toHaveCount(4);
  const ids = await page.locator("button.open").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id!));
  const requested: string[] = [];
  page.on("request", (req) => requested.push(new URL(req.url()).pathname));
  const displayPath = (id: string) => new RegExp(`/photos/${id}/display$`);

  await page.locator("button.open").first().click();
  await expect.poll(() => requested.some((p) => displayPath(ids[2]).test(p))).toBe(true);
  expect(requested.some((p) => displayPath(ids[3]).test(p))).toBe(false);
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => requested.some((p) => displayPath(ids[3]).test(p))).toBe(true);
});

test("the viewer's position text is right after opening and after stepping forward twice and back once", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'position-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Position party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-19");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(
    [1, 2, 3, 4].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) })),
  );
  await expect(page.locator("button.open")).toHaveCount(4);

  await page.locator("button.open").nth(1).click();
  await expect(page.locator("#position")).toHaveText("2 of 4");
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#position")).toHaveText("3 of 4");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#position")).toHaveText("4 of 4");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#position")).toHaveText("3 of 4");
});

test("host deletes a photo after confirming; guests have no delete button",async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `deleter-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Delete party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-16");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("#delete")).toBeHidden();

  await context.addCookies([{ name: "guest_name", value: "Host", url: BASE_URL }]);
  await host.goto(path);
  await expect(host.locator("button.open")).toHaveCount(1);
  await host.locator("button.open").click();
  await chooseFromMore(host, "Delete photo");
  await expect(host.locator("#delete-sheet")).toBeVisible();
  const sheetButtons = host.locator("#delete-sheet button");
  const inSheet = () => host.evaluate(() => !!document.activeElement?.closest("#delete-sheet"));
  for (let i = 0; i < 2 * (await sheetButtons.count()) + 1; i++) {
    await host.keyboard.press("Tab");
    expect(await inSheet()).toBe(true);
  }
  await host.keyboard.press("Shift+Tab");
  expect(await inSheet()).toBe(true);
  await host.locator("#delete-cancel").click();
  await expect(host.locator("#delete-sheet")).toBeHidden();
  await expect(host.locator("#more-btn")).toBeFocused();
  await host.waitForFunction(() => history.state?.viewer === true);
  await expect(host.locator("#viewer")).toBeVisible();
  await expect(host.locator("button.open")).toHaveCount(1);
  await chooseFromMore(host, "Delete photo");
  await host.locator("#delete-confirm").click();
  await expect(host.locator("#viewer")).toBeHidden();
  await expect(host.getByRole("status").filter({ hasText: "Photo deleted" })).toHaveCount(1);
  await expect(host.locator("button.open")).toHaveCount(0);
  await host.waitForFunction(() => !history.state?.viewer);
  await host.reload();
  await expect(host.locator("button.open")).toHaveCount(0);
});

test("host revokes a link after confirming; the old link 404s and the new one shows", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `revoker-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Revoke party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const card = host.locator("section.event");
  const oldLink = await card.locator(".copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  const sheet = host.locator("#revoke-sheet");
  await goToHostPage(host, "Settings");
  await card.getByRole("button", { name: "Revoke link" }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  await goToHostPage(host, "Share");
  await expect(card.locator(".copy")).toHaveAttribute("data-link", oldLink);

  await goToHostPage(host, "Settings");
  await card.getByRole("button", { name: "Revoke link" }).click();
  await expect(sheet).toContainText("Printed QR codes and shared links will stop working. Guests will need the new link.");
  await sheet.getByRole("button", { name: "Revoke and make a new link" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+\/settings$/);
  await goToHostPage(host, "Share");
  await expect(card.locator(".copy")).not.toHaveAttribute("data-link", oldLink);
  const newLink = await card.locator(".copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  await expect(card.getByRole("button", { name: "Show QR code" })).toBeVisible();

  expect((await page.request.get(new URL(oldLink).pathname)).status()).toBe(404);
  expect((await page.request.get(new URL(newLink).pathname)).status()).toBe(200);
});

test("host sees the expiry date and extends the event once", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `expiry-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Expiry party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/").pop()}`);
  const extend = host.getByRole("button", { name: /^Extend by 30 days/ });
  const dateline = host.locator(".appbar .dateline");
  const before = (await dateline.textContent())!;
  expect(before).toContain("days left");
  await goToHostPage(host, "Settings");
  await extend.click();
  await host.locator("#extend-sheet").getByRole("button", { name: "Extend by 30 days" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+\/settings$/);
  await expect(extend).toHaveCount(0);
  await expect(dateline).not.toHaveText(before);
});

test("event header stays visible while scrolling and the count updates", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `header-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Header party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await expect(page.locator("#counter")).toHaveText("000");
  const files = Array.from({ length: 24 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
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
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Faces party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-19");
  await host.getByRole("button", { name: "Create event" }).click();
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Let guests find photos/ }).click();
  const box = host.getByRole("switch", { name: "Let guests find photos they’re in" });
  await expect(box).not.toBeChecked();
  await expect(host.getByText("we never store anyone’s face")).toBeVisible();
  const saved = expect(host.locator("#toast")).toHaveText("Saved");
  await box.check();
  await saved;
  await host.reload();
  await goToHostPage(host, "Settings");
  await expect(host.getByRole("button", { name: /^Let guests find photos/ })).toContainText("On");
});

test("photos I am in switch sits on one row with its label and saves on flip", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'switch-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Switch party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-20");
  await host.getByRole("button", { name: "Create event" }).click();
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Let guests find photos/ }).click();
  await host.locator("#faces-sheet").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const toggle = host.getByRole("switch", { name: "Let guests find photos they’re in" });
  const [t, l] = [await toggle.boundingBox(), await host.locator("#faces-sheet .switch-row span").first().boundingBox()];
  expect(t!.width).toBeLessThan(60);
  expect(Math.abs(t!.y + t!.height / 2 - (l!.y + l!.height / 2))).toBeLessThan(6);
  const saved = expect(host.locator("#toast")).toHaveText("Saved");
  await toggle.click();
  await saved;
  await host.reload();
  await goToHostPage(host, "Settings");
  await expect(host.getByRole("button", { name: /^Let guests find photos/ })).toContainText("On");
});

test("the back button closes the photo viewer and stays on the event page", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'back-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Back party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-17");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Bea");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#viewer")).toBeHidden();
  expect(new URL(page.url()).pathname).toBe(path);

  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.locator("#close").click();
  await expect(page.locator("#viewer")).toBeHidden();
  expect(new URL(page.url()).pathname).toBe(path);
  // Closing steps back off the viewer's history entry; a goBack started before that lands would race it.
  await page.waitForFunction(() => !history.state?.viewer);
  await page.goBack();
  expect(new URL(page.url()).pathname).not.toBe(path);
});

test("going back with the delete question open leaves a page that still answers taps", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('back-delete-${RUN}@example.com', 'Back from delete', '2027-01-17', '${token}', ${Date.now()})`);
  await page.goto(`/e/${token}`);
  await joinAs(page, "Bea");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);

  await page.locator("button.open").first().click();
  await page.locator("#delete").click();
  await expect(page.locator("#delete-sheet")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#viewer")).toBeHidden();
  await expect(page.locator("#delete-sheet")).toHaveJSProperty("open", false);
  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
});

test("the viewer shows the blurred thumbnail until the display copy has loaded", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'placeholder-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Placeholder party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-18");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/photos\/[^/]+\/display$/, async (route) => {
    await gate;
    await route.continue();
  });

  await page.locator("button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#slide-full")).toHaveClass(/loading/);
  await expect(page.locator("#placeholder")).toBeVisible();
  await expect(page.locator("#placeholder")).toHaveAttribute("src", /\/thumb$/);

  release();
  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);
  await expect(page.locator("#placeholder")).toBeHidden();
});
