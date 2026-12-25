import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const VIEWPORT = { width: 360, height: 740 };
const FREE_PHOTO_LIMIT = 2_000;
const BIGGEST_PHOTO_LIMIT = 50_000;

test.use({ viewport: VIEWPORT });

function makeEvent(email: string, plan: string, photos: number): string {
  const shareToken = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('${email}', 'Full party ${RUN}', '2027-01-15', '${shareToken}', ${Date.now()}, ${Date.now() + 90 * 86400_000}, '${plan}')`,
  );
  const id = runSql(`SELECT id FROM events WHERE share_token = '${shareToken}'`).match(/"id":\s*(\d+)/)![1]!;
  runSql(
    `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${photos})
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ${id}, 'Zoe', 'image/jpeg', 1 FROM seq`,
  );
  return id;
}

async function signedInHost(browser: Browser, email: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context;
}

test("the host of a full free event is told near the top of the page, can upgrade from it, and the notice goes once there is room", async ({ browser }) => {
  const email = `full-free-${RUN}@example.com`;
  const id = makeEvent(email, "free", FREE_PHOTO_LIMIT);
  const context = await signedInHost(browser, email);
  const host = await context.newPage();
  await host.goto(`/host/events/${id}`);

  const notice = host.locator("#photos-full");
  await expect(notice).toContainText("This event is full, so guests can’t add more photos.");
  await expect(notice).toContainText("It holds 2,000 photos.");
  const noticeTop = (await notice.boundingBox())!.y;
  const shareTop = (await host.locator("#share").boundingBox())!.y;
  expect(noticeTop).toBeLessThan(shareTop);

  const upgrade = notice.getByRole("button", { name: "Upgrade" });
  expect((await upgrade.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await upgrade.click();
  await expect(host.locator("#upgrade-sheet")).toBeVisible();
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  runSql(`DELETE FROM photos WHERE rowid = (SELECT MAX(rowid) FROM photos WHERE event_id = ${id})`);
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#share")).toBeVisible();
  await expect(host.locator("#photos-full")).toHaveCount(0);
  await context.close();
});

test("a full event on the biggest plan says to delete photos, with no upgrade button", async ({ browser }) => {
  const email = `full-top-${RUN}@example.com`;
  const id = makeEvent(email, "guests_500", BIGGEST_PHOTO_LIMIT);
  const context = await signedInHost(browser, email);
  const host = await context.newPage();
  await host.goto(`/host/events/${id}`);

  const notice = host.locator("#photos-full");
  await expect(notice).toContainText("This event is full, so guests can’t add more photos.");
  await expect(notice).toContainText("It holds 50,000 photos. You’re on the biggest plan, so to make room, open your event and delete photos you don’t need.");
  await expect(notice.getByRole("button")).toHaveCount(0);
  await context.close();
});

test("a guest whose photos fill the event stops sending the rest after the first refusal and sees one message", async ({ page }) => {
  const id = makeEvent(`full-guest-${RUN}@example.com`, "free", FREE_PHOTO_LIMIT - 1);
  const shareToken = runSql(`SELECT share_token FROM events WHERE id = ${id}`).match(/"share_token":\s*"([0-9a-f]+)"/)![1]!;
  const picked = 12;
  const sentAt: number[] = [];
  let firstRefusalAt = Infinity;
  const isUpload = (url: string, method: string) => method === "POST" && /\/photos(\/direct)?$/.test(new URL(url).pathname);
  page.on("request", (request) => {
    if (isUpload(request.url(), request.method())) sentAt.push(Date.now());
  });
  page.on("response", (response) => {
    const isRefusal = isUpload(response.url(), response.request().method()) && response.status() === 403;
    if (isRefusal) firstRefusalAt = Math.min(firstRefusalAt, Date.now());
  });

  await page.goto(`/e/${shareToken}`);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(Array.from({ length: picked }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) })));

  const status = page.locator("#status");
  await expect(status).toContainText("This event is full, so 11 photos weren’t added.");
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(picked - 1);
  await expect(page.locator("#status button")).toHaveCount(1);
  expect(sentAt.filter((at) => at > firstRefusalAt).length).toBeLessThanOrEqual(1);
  expect(sentAt.length).toBeLessThan(picked);
  expect(runSql(`SELECT COUNT(*) AS n FROM photos WHERE event_id = ${id}`)).toMatch(/"n":\s*2000\b/);

  await page.locator('.uploading[data-state="failed"] button.local').first().click();
  await expect(page.locator("#unsent-reason")).toContainText("This event is full, with 2,000 photos.");
});

test("an event made before pricing never says it is full",async ({ browser }) => {
  const email = `full-legacy-${RUN}@example.com`;
  const id = makeEvent(email, "before_pricing", FREE_PHOTO_LIMIT);
  const context = await signedInHost(browser, email);
  const host = await context.newPage();
  await host.goto(`/host/events/${id}`);

  await expect(host.locator("#share")).toBeVisible();
  await expect(host.locator("#photos-full")).toHaveCount(0);
  await expect(host.locator("body")).not.toContainText("This event is full");
  await context.close();
});
