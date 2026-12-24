import { createHash, randomBytes } from "node:crypto";
import { type Browser, expect, type Page, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";
import { chooseFromMore } from "./viewer-more";

const RUN = randomBytes(3).toString("hex");
const PAST_BAR_HIDE_MS = 4_000;
const PAST_ANNOUNCE_MS = 1_000;
const CLOCK_JUMP_MS = 60_000;
const GUESTS = ["Cleo", "Dan", "Ana"];

type Party = { path: string; host: Page; photoId(place: number): string };

async function createParty(browser: Browser, name: string, photoCount: number): Promise<Party> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${name}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .link").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  const idStart = `00000000-0000-4000-8000-${randomBytes(3).toString("hex")}`;
  const guest = `CASE i % 3 ${GUESTS.map((g, i) => `WHEN ${i} THEN '${g}'`).join(" ")} END`;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${photoCount})
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at)
     SELECT '${idStart}' || printf('%06x', i), (SELECT id FROM events WHERE share_token = '${path.split("/")[2]}'), ${guest}, 'image/jpeg', 1000 + i FROM n`,
  );
  return { path, host, photoId: (place) => idStart + place.toString(16).padStart(6, "0") };
}

async function openFirstPhoto(page: Page, path: string) {
  await page.goto(path);
  await page.locator("button.open").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#viewer")).toBeVisible();
}

test("on a computer the viewer's controls stay, with or without a key press or focus", async ({ browser, page }) => {
  const { path } = await createParty(browser, "keys", 3);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.install();
  await openFirstPhoto(page, path);
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  await expect(page.locator("#next")).toBeVisible();

  await page.keyboard.press("Shift");
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(page.locator("#viewer-bar")).toBeVisible();
  const like = page.locator("#like-full");
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(like).toBeFocused({ timeout: 200 });
  }).toPass();
  await page.clock.runFor(PAST_BAR_HIDE_MS);
  await expect(like).toBeVisible();
});

test("the viewer says who each photo is from and its position, once someone stops on it", async ({ browser, page }) => {
  const { path } = await createParty(browser, "says", 6);
  await page.clock.install();
  const said = page.locator("#viewer").getByRole("status").filter({ hasText: "Photo by" });
  await openFirstPhoto(page, path);
  await page.clock.pauseAt(Date.now() + CLOCK_JUMP_MS);
  await expect(said).toHaveText("Photo by Cleo, 1 of 6");

  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(page.locator("#who")).toHaveText("Ana");
  await expect(said).toHaveText("Photo by Cleo, 1 of 6");
  await page.clock.runFor(PAST_ANNOUNCE_MS);
  await expect(said).toHaveText("Photo by Ana, 5 of 6");
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`closing the viewer returns to the photo last shown, with motion ${reducedMotion}`, async ({ browser, page }) => {
    const { path } = await createParty(browser, `back-${reducedMotion}`, 80);
    await page.emulateMedia({ reducedMotion });
    await openFirstPhoto(page, path);
    for (let i = 0; i < 60; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.locator("#viewer")).toBeHidden();
    const last = page.locator("button.open").nth(60);
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 1 });
  });
}

test("cover, delete and report say when the request never reaches the server, and can be tried again", async ({ browser, page }) => {
  const { path, host } = await createParty(browser, "offline", 2);
  for (const who of [host, page]) await who.route(/\/photos\/[^/]+\/(cover|delete|report)$/, (route) => route.abort());

  await openFirstPhoto(host, path);
  await chooseFromMore(host, "Use as cover");
  await expect(host.locator("#toast")).toHaveText("Couldn’t set the cover photo.");
  await expect(host.locator("#use-as-cover")).toBeEnabled();

  await chooseFromMore(host, "Delete photo");
  await host.locator("#delete-confirm").click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t delete the photo.");
  await expect(host.locator("#delete-confirm")).toBeEnabled();
  await expect(host.locator("#grid figure")).toHaveCount(2);

  await page.goto(path);
  await joinAs(page, "Eve");
  await openFirstPhoto(page, path);
  const report = page.getByRole("button", { name: "Report to host" });
  await report.click();
  const ask = page.getByRole("dialog", { name: "Report this photo?" });
  await ask.getByRole("button", { name: "Report", exact: true }).click();
  await expect(ask.getByRole("alert")).toHaveText("Couldn’t report the photo. Try again.");
  await expect(ask.getByRole("button", { name: "Report", exact: true })).toBeEnabled();
});

test("a link to the oldest of 1,200 photos asks for big pages and says the photo is being opened", async ({ browser, page }) => {
  const { path, photoId } = await createParty(browser, "link", 1200);
  const pages: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/[?&]fragment=1/, async (route) => {
    pages.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.goto(`${path}#photo-${photoId(1)}`);
  await expect(page.locator("#toast")).toHaveText("Opening the photo…");
  await expect(page.locator("#toast")).toBeVisible();
  await expect(page.locator("#toast")).toBeInViewport({ ratio: 1 });
  release();
  await expect(page.locator("#viewer")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#toast")).toBeHidden();
  await expect(page.locator("#who")).toHaveText("Dan");
  expect(pages.length).toBeLessThanOrEqual(4);
});

test("an arrow key moves one photo when the photo strip has focus", async ({ browser, page }) => {
  const { path } = await createParty(browser, "strip", 6);
  await openFirstPhoto(page, path);
  await page.evaluate(() => {
    window.addEventListener("keydown", (e) => {
      document.body.dataset.stripScroll = e.defaultPrevented ? "stopped" : "running";
    });
  });
  for (const [key, position] of [["ArrowRight", "2 of 6"], ["ArrowRight", "3 of 6"], ["ArrowLeft", "2 of 6"]] as const) {
    await page.locator("#stage").focus();
    await expect(page.locator("#stage")).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.locator("body")).toHaveAttribute("data-strip-scroll", "stopped");
    await expect(page.locator("#position")).toHaveText(position);
  }
});

test("comments, Highlights, likers and albums say when the request never reaches the server", async ({ browser }) => {
  const { path, host, photoId } = await createParty(browser, "silent", 2);
  const eventId = `(SELECT id FROM events WHERE share_token = '${path.split("/")[2]}')`;
  const newest = photoId(2);
  runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${eventId}, 'Ceremony', 1000)`);
  runSql(`INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES ('${newest}', 'Ana', 'Lovely', 1000)`);
  runSql(`INSERT INTO likes (photo_id, guest_name, created_at) VALUES ('${newest}', 'Ana', 1000)`);
  const requests = /\/photos\/[^/]+\/(comments|comments\/\d+\/delete|star|like|album)$/;
  const toast = host.locator("#toast");
  const comment = host.locator("#comments .comment");

  await host.route(requests, (route) => route.abort());
  await openFirstPhoto(host, path);
  await host.locator("#comments-btn").click();
  await expect(toast).toHaveText("Couldn’t load the comments.");
  await expect(comment).toHaveCount(0);
  await host.locator("#comments-close").click();

  await host.unroute(requests);
  await host.locator("#comments-btn").click();
  await expect(comment).toHaveCount(1);

  await host.route(requests, (route) => route.abort());
  const question = host.getByRole("dialog", { name: "Delete this comment for everyone?" });
  const deleteComment = question.getByRole("button", { name: "Delete comment" });
  await comment.getByRole("button", { name: "Delete comment" }).click();
  await deleteComment.click();
  await expect(toast).toHaveText("Couldn’t delete the comment.");
  await expect(comment).toHaveCount(1);
  await expect(deleteComment).toBeEnabled();
  await question.getByRole("button", { name: "Cancel" }).click();
  await host.locator("#comments-close").click();

  await host.locator("#star-full").click();
  await expect(toast).toHaveText("Couldn’t add the photo to Highlights.");
  await expect(host.locator("#star-full")).toHaveAttribute("aria-pressed", "false");

  await host.locator("#liked-by").click();
  await expect(toast).toHaveText("Couldn’t show who liked the photo.");
  await expect(host.locator("#likers-sheet")).toBeHidden();

  await chooseFromMore(host, "Add to album");
  const album = host.getByRole("button", { name: "Ceremony" }).and(host.locator(".album-choice"));
  await album.click();
  await expect(toast).toHaveText("Couldn’t change the album.");
  await expect(album).toBeEnabled();

  await host.unroute(requests);
  await album.click();
  await expect(toast).toHaveText("Added to album");
});

test("a comment deleted before the list loaded stays gone once it loads", async ({ browser }) => {
  const { path, host } = await createParty(browser, "gone", 1);
  const isList = /\/photos\/[^/]+\/comments$/;
  await host.route(isList, (route) => (route.request().method() === "GET" ? route.abort() : route.continue()));
  await host.context().addCookies([{ name: "guest_name", value: "Ana", url: BASE_URL }]);
  await openFirstPhoto(host, path);
  await host.locator("#comments-btn").click();
  await expect(host.locator("#toast")).toHaveText("Couldn’t load the comments.");

  const comments = host.locator("#comments .comment");
  for (const text of ["First", "Second"]) {
    await host.locator("#comment-input").fill(text);
    await host.getByRole("button", { name: "Post" }).click();
    await expect(comments.filter({ hasText: text })).toHaveCount(1);
  }
  await comments.filter({ hasText: "First" }).getByRole("button", { name: "Delete comment" }).click();
  await host.getByRole("dialog", { name: "Delete this comment for everyone?" }).getByRole("button", { name: "Delete comment" }).click();
  await expect(comments).toHaveCount(1);
  await host.locator("#comments-close").click();

  await host.unroute(isList);
  const listed = host.waitForResponse(isList);
  await host.locator("#comments-btn").click();
  await listed;
  await expect(host.locator("#toast")).toBeHidden();
  await expect(comments).toHaveCount(1);
  await expect(comments).toContainText("Second");
});
