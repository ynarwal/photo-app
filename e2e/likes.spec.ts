import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests like and unlike a photo from the viewer", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `likes-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Likes party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  const gridLike = page.locator("figure button.like");
  await expect(gridLike).toBeHidden();
  await page.locator("button.open").click();
  await expect(page.locator("#like-full .n")).toHaveText("0");
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("1");
  await expect(gridLike).toHaveAttribute("aria-label", "Like photo by Cleo, 1 like");
  // The like shows before the server saves it; reloading earlier would cancel the save.
  await expect(page.locator("#like-full")).not.toHaveAttribute("data-saving");

  await page.reload();
  await page.locator("button.open").click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("1");
  await page.locator("#like-full").click();
  await expect(page.locator("#like-full .n")).toHaveText("0");
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "false");
});

test("a like shows before the server answers, ignores repeat taps and reverts on failure", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'optimistic-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Optimistic party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();

  const like = page.locator("#like-full");
  let requests = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/like", async (route) => {
    requests += 1;
    await gate;
    await route.continue();
  });

  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like.locator(".n")).toHaveText("1");
  await expect(like).toHaveAttribute("data-saving", "");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  release();
  await expect(like).not.toHaveAttribute("data-saving");
  await expect(like.locator(".n")).toHaveText("1");
  expect(requests).toBe(1);

  await page.unroute("**/like");
  let fail: () => void = () => {};
  const failGate = new Promise<void>((resolve) => { fail = resolve; });
  await page.route("**/like", async (route) => {
    await failGate;
    await route.fulfill({ status: 500, body: "no" });
  });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await expect(like.locator(".n")).toHaveText("0");
  fail();
  await expect(like).not.toHaveAttribute("data-saving");
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like.locator(".n")).toHaveText("1");
  await expect(page.locator("#toast")).toHaveText("Couldn’t remove your like from the photo.");
});

test("a guest past the hourly like limit is told so and the heart goes back, while another guest's like still counts", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'like-limit-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Like limit ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;
  const shareToken = path.replace("/e/", "");

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  const like = page.locator("#like-full");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).not.toHaveAttribute("data-saving");

  const cookie = (await page.context().cookies()).find((c) => c.name === `guest_id_${shareToken}`);
  const guestId = cookie!.value.split(".")[0];
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 499)
    INSERT INTO like_attempts (event_id, guest_id, attempted_at)
    SELECT events.id, '${guestId}', ${Date.now()} FROM events, n WHERE events.share_token = '${shareToken}'`);

  await like.click();
  await expect(page.locator("#toast")).toHaveText("You’ve liked a lot of photos in the last hour. Please wait a little and try again.");
  await expect(like).not.toHaveAttribute("data-saving");
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like.locator(".n")).toHaveText("1");

  const other = await (await browser.newContext()).newPage();
  await other.goto(path);
  await joinAs(other, "Dev");
  await other.locator("button.open").click();
  await other.locator("#like-full").click();
  await expect(other.locator("#like-full")).not.toHaveAttribute("data-saving");
  await expect(other.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(other.locator("#like-full .n")).toHaveText("2");
});

test("the number beside the heart likes the photo too, and Liked by lists who liked it, newest first", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'likers-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Likers party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo Smith");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  const photoId = await page.locator("button.open").getAttribute("data-id");
  runSql(`INSERT INTO likes (photo_id, guest_name, created_at) VALUES ('${photoId}', 'Aunt May Jones', ${Date.now() - 1000})`);

  await page.reload();
  await page.locator("button.open").click();
  const likedBy = page.locator("#liked-by");
  await expect(likedBy).toHaveText("Liked by 1");
  await page.locator("#like-full .n").click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("2");
  await expect(page.locator("#like-full")).not.toHaveAttribute("data-saving");
  await expect(likedBy).toHaveText("Liked by 2");
  await likedBy.click();
  const sheet = page.locator("#likers-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("li")).toHaveText(["Cleo", "Aunt"]);
  await page.locator("#likers-close").click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#like-full .n")).toHaveText("2");
});

// Chromium lays out in 1/64 px steps, so a CSS 2px gap can measure 2.015625.
const LAYOUT_EPSILON = 1 / 32;

test("grid tiles sit edge to edge with 2px gaps and nothing under them", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'edge-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Edge party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  const files = ["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#grid figure")).toHaveCount(4);

  const boxes = await page.locator("#grid figure").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  const sideGap = boxes[1].left - boxes[0].right;
  const rowGap = boxes[3].top - boxes[0].bottom;
  expect(sideGap).toBeGreaterThanOrEqual(0);
  expect(sideGap).toBeLessThanOrEqual(2 + LAYOUT_EPSILON);
  expect(rowGap).toBeGreaterThanOrEqual(0);
  expect(rowGap).toBeLessThanOrEqual(2 + LAYOUT_EPSILON);
});
