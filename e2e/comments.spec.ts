import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("guests comment on a photo and the host deletes the comment", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `comments-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Comments party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  await page.getByLabel("Add a comment").fill("<b>Lovely</b>");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments p")).toHaveText("Cleo<b>Lovely</b>");
  await expect(page.locator("#comments button")).toHaveCount(0);
  await expect(page.locator("#comments .avatar")).toHaveText("C");
  await expect(page.locator("#comments .by")).toHaveText("Cleo");
  await expect(page.locator("#comments time")).toHaveText("just now");

  await host.goto(path);
  await host.locator("button.open").click();
  await expect(host.locator("#comments-btn-count")).toHaveText("1");
  await host.locator("#comments-btn").click();
  await expect(host.locator("#comments p")).toHaveText(/<b>Lovely<\/b>/);
  const question = host.getByRole("dialog", { name: "Delete this comment for everyone?" });
  let deletes = 0;
  await host.route("**/comments/*/delete", (route) => {
    deletes += 1;
    return deletes === 1 ? route.fulfill({ status: 500, body: "" }) : route.fallback();
  });
  await host.locator("#comments").getByRole("button", { name: "Delete comment" }).click();
  await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(host.locator("#comments p")).toHaveCount(1);
  expect(deletes).toBe(0);

  await host.locator("#comments").getByRole("button", { name: "Delete comment" }).click();
  await question.getByRole("button", { name: "Delete comment" }).click();
  await expect(host.locator("#toast")).toContainText("Couldn’t delete the comment.");
  await expect(host.locator("#comments p")).toHaveCount(1);
  await question.getByRole("button", { name: "Delete comment" }).click();
  await expect(question).toBeHidden();
  await expect(host.locator("#comments p")).toHaveCount(0);
  await expect(host.locator("#viewer")).toBeVisible();

  await page.reload();
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  await expect(page.locator("#comments p")).toHaveCount(0);
});

test("comment form fits the viewer on a 360px phone", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentfit-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment fit ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await page.locator("button.open").click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.locator("#comments-btn").click();
  const input = (await page.locator("#comment-input").boundingBox())!;
  const post = (await page.locator("#comment-form button").boundingBox())!;
  const viewer = (await page.locator("#viewer").boundingBox())!;
  expect(input.width).toBeGreaterThan(post.width);
  expect(input.x).toBeGreaterThanOrEqual(viewer.x);
  expect(post.x + post.width).toBeLessThanOrEqual(viewer.x + viewer.width);
  expect(input.height).toBeGreaterThanOrEqual(44);
  expect(post.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("#comment-input")).toHaveAttribute("placeholder", "Add a comment…");
});

const LONG_URL = `https://example.com/${"a".repeat(200)}`;

async function viewerWithManyComments(browser: Browser, page: Page) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentlayout-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment layout ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  const bodies = [LONG_URL, "A long one ".repeat(20), "😀🎉❤️", ...Array.from({ length: 11 }, (_, i) => `Comment ${i}`)];
  for (const body of bodies) {
    await page.evaluate(async (text) => {
      const id = (document.querySelector("button.open") as HTMLElement).dataset.id;
      await fetch(`${location.pathname}/photos/${id}/comments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: text }) });
    }, body);
  }
  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  return bodies.length;
}

test("comments sheet stays off the photo on a phone", async ({ browser, page }) => {
  await page.setViewportSize({ width: 390, height: 710 });
  const count = await viewerWithManyComments(browser, page);
  await expect(page.locator("#comments-btn-count")).toHaveText(String(count));
  await expect(page.locator("#comments-panel")).toBeHidden();

  await page.locator("#comments-btn").click();
  await expect(page.locator("#comments-panel")).toBeVisible();
  await expect(page.locator("#comment-input")).toBeFocused();
  await page.locator("#comments-panel").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const panel = (await page.locator("#comments-panel").boundingBox())!;
  expect(panel.y + panel.height).toBeLessThanOrEqual(710);
  const form = (await page.locator("#comment-form").boundingBox())!;
  expect(form.y + form.height).toBeGreaterThan(panel.y + panel.height - 40);
  const overflow = await page.locator("#comments").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.keyboard.press("Escape");
  await expect(page.locator("#comments-panel")).toBeHidden();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#comments-btn")).toBeFocused();
});

test("comments sit beside the photo from 900px", async ({ browser, page }) => {
  await page.setViewportSize({ width: 1020, height: 700 });
  await viewerWithManyComments(browser, page);
  await expect(page.locator("#comments-panel")).toBeVisible();
  const image = (await page.locator("#full").boundingBox())!;
  const panel = (await page.locator("#comments-panel").boundingBox())!;
  expect(image.x + image.width).toBeLessThanOrEqual(panel.x + 1);
  const overflow = await page.locator("#comments").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a slow network posts a comment once and failure keeps the text", async ({ browser, page }) => {
  await page.setViewportSize({ width: 390, height: 710 });
  await viewerWithManyComments(browser, page);
  await page.locator("#comments-btn").click();

  let posts = 0;
  await page.route("**/comments", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts += 1;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await expect(page.locator("#comments p")).not.toHaveCount(0);
  const before = await page.locator("#comments p").count();
  const post = page.locator("#comment-form button");
  await page.getByLabel("Add a comment").fill("Only once");
  await post.click();
  await expect(post).toBeDisabled();
  await expect(post).toHaveText("Posting…");
  await post.dispatchEvent("click");
  await page.getByLabel("Add a comment").press("Enter");
  await expect(post).toBeEnabled();
  await expect(post).toHaveText("Post");
  await expect(page.locator("#comments p")).toHaveCount(before + 1);
  expect(posts).toBe(1);

  await page.unroute("**/comments");
  await page.route("**/comments", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByLabel("Add a comment").fill("Keep me");
  await post.click();
  await expect(post).toBeEnabled();
  await expect(page.getByLabel("Add a comment")).toHaveValue("Keep me");
  await expect(page.locator("#toast")).toBeVisible();
  await expect(page.locator("#toast")).toHaveText("Couldn’t post the comment.");
});

test("a guest past the hourly comment limit is told so and the comment isn't posted", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: `Comment limit ${RUN}` });
  const token = path.replace("/e/", "");
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  await page.getByLabel("Add a comment").fill("First");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments p")).toHaveCount(1);

  const cookie = (await page.context().cookies()).find((c) => c.name === `guest_id_${token}`);
  const guestId = cookie!.value.split(".")[0];
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 99)
    INSERT INTO comments (photo_id, guest_name, body, created_at, guest_id)
    SELECT comments.photo_id, 'Cleo', 'Again', ${Date.now()}, '${guestId}' FROM comments, n WHERE comments.guest_id = '${guestId}' AND comments.body = 'First'`);

  await page.getByLabel("Add a comment").fill("One too many");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#toast")).toHaveText("You’ve posted a lot of comments in the last hour. Please wait a little and try again.");
  await expect(page.getByLabel("Add a comment")).toHaveValue("One too many");
  await expect(page.locator("#comments p")).toHaveCount(1);
  const [saved] = JSON.parse(runSql(`SELECT COUNT(*) AS n FROM comments WHERE body = 'One too many' AND guest_id = '${guestId}'`)) as { results: { n: number }[] }[];
  expect(saved!.results[0]!.n).toBe(0);
});

test("comment form shows a character count within 50 of the limit", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentcount-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment count ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  const input = page.getByLabel("Add a comment");
  const count = page.locator("#comment-chars");
  await input.fill("a".repeat(449));
  await expect(count).toBeHidden();
  await input.fill("a".repeat(450));
  await expect(count).toBeVisible();
  await expect(count).toHaveText("450 / 500");
  await input.fill("a".repeat(500));
  await expect(count).toHaveText("500 / 500");
  await input.fill("");
  await expect(count).toBeHidden();
});

test("the comments panel follows a downward drag, springs back, then closes", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentdrag-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment drag ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 390, height: 710 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  const panel = page.locator("#comments-panel");
  await expect(panel).toHaveClass(/open/);
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));

  const head = (await page.locator("#comments-panel .panel-head").boundingBox())!;
  const x = head.x + head.width / 2;
  const y = head.y + head.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 5 });
  await expect(panel).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 30)");
  await page.mouse.up();
  await expect(panel).toHaveClass(/open/);
  await expect(panel).toHaveCSS("transform", "none");

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 120, { steps: 5 });
  await page.mouse.up();
  await expect(panel).not.toHaveClass(/open/);
  await expect(panel).toBeHidden();
});

test("a comment posted while the list is still loading stays on screen", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentrace-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment race ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  let sendList = () => {};
  const posted = new Promise<void>((resolve) => (sendList = resolve));
  let listWasRead = () => {};
  const emptyListRead = new Promise<void>((resolve) => (listWasRead = resolve));
  await page.route("**/comments", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const emptyList = await route.fetch();
    listWasRead();
    await posted;
    await route.fulfill({ response: emptyList });
  });

  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  await emptyListRead;
  await page.getByLabel("Add a comment").fill("Lovely day");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments .by")).toHaveText("Cleo");
  const listArrived = page.waitForResponse((res) => res.url().endsWith("/comments") && res.request().method() === "GET");
  sendList();
  await (await listArrived).finished();
  await page.getByLabel("Add a comment").fill("And the cake");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments p")).toHaveText(["CleoLovely day", "CleoAnd the cake"]);
  await expect(page.locator("#comments-btn-count")).toHaveText("2");
});

test("posting and deleting comments by keyboard is read out and keeps the place", async ({ browser, page }) => {
  const { host, path } = await hostEvent(browser, { name: `Comment keys ${RUN}` });
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await page.locator('#grid figure[data-mine="1"]:not(.uploading) button.open').click();
  await expect(page.locator("#photo-announce")).toHaveText("Photo by Cleo, 1 of 1");
  await page.locator("#comments-btn").click();
  const post = page.locator("#comment-form button");
  for (const words of ["What a day", "And the cake"]) {
    await page.getByLabel("Add a comment").fill(words);
    await post.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#comments p").filter({ hasText: words })).toHaveCount(1);
    await expect(page.getByRole("status").filter({ hasText: `Comment posted: ${words}` })).toHaveCount(1);
    await expect(post).toBeFocused();
  }

  await host.goto(path);
  await host.locator("button.open").click();
  await expect(host.locator("#photo-announce")).toHaveText("Photo by Cleo, 1 of 1");
  await host.locator("#comments-btn").click();
  const deletes = host.locator("#comments").getByRole("button", { name: "Delete comment" });
  const confirm = host.getByRole("dialog", { name: "Delete this comment for everyone?" }).getByRole("button", { name: "Delete comment" });
  await expect(deletes).toHaveCount(2);
  await deletes.first().focus();
  await host.keyboard.press("Enter");
  await host.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(deletes.first()).toBeFocused();
  await host.keyboard.press("Enter");
  await confirm.focus();
  await host.keyboard.press("Enter");
  await expect(deletes).toHaveCount(1);
  await expect(host.getByRole("status").filter({ hasText: "Comment deleted" })).toHaveCount(1);
  await expect(deletes).toBeFocused();
  await host.keyboard.press("Enter");
  await confirm.focus();
  await host.keyboard.press("Enter");
  await expect(deletes).toHaveCount(0);
  await expect(host.getByRole("button", { name: "Close comments" })).toBeFocused();
});

test("a guest who calls themselves Host doesn't look like the host's comment", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'fakehost-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Fake host ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  await page.goto(path);
  await joinAs(page, " host ");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  await page.getByLabel("Add a comment").fill("I am the host now");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments .comment")).toHaveCount(1);

  await host.goto(path);
  await host.locator("button.open").click();
  await host.locator("#comments-btn").click();
  await expect(host.locator("#comments .comment")).toHaveCount(1);
  await host.getByLabel("Add a comment").fill("Welcome, everyone");
  await host.getByRole("button", { name: "Post" }).click();
  await expect(host.locator("#comments .comment")).toHaveCount(2);

  await page.reload();
  await page.locator("button.open").click();
  await page.locator("#comments-btn").click();
  const [fake, real] = [page.locator("#comments .comment").nth(0), page.locator("#comments .comment").nth(1)];
  await expect(real.locator("p")).toHaveText("HostWelcome, everyone");
  await expect(fake.locator("p")).toHaveText(/^host\s*I am the host now$/);
  await expect(real.locator(".host-tag")).toBeVisible();
  await expect(real.locator(".host-tag")).toHaveCSS("background-color", "rgb(255, 186, 0)");
  await expect(fake.locator(".host-tag")).toHaveCount(0);
});
