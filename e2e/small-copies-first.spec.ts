import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { ASSISTANT_SERVER, ASSISTANT_URL, distinct, runSql } from "./worker";

// The server with FEATURE_FLAG_SMALL_COPIES_FIRST on is the one the assistant's spec uses.
test.use({ baseURL: ASSISTANT_URL });

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const ORIGINAL_POST = /\/photos\/[0-9a-f-]{36}\/original$/;

type Request = { method(): string; url(): string };

const isOriginalPost = (request: Request) => request.method() === "POST" && ORIGINAL_POST.test(request.url());
const isFirstStep = (request: Request) => request.method() === "POST" && /\/photos(\/known|\/direct)?$/.test(request.url());

function addEvent(name: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('split-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
    ASSISTANT_SERVER,
  );
  return token;
}

function awaitingOriginal(photoId: string): number {
  const [{ results }] = JSON.parse(runSql(`SELECT awaiting_original FROM photos WHERE id = '${photoId}'`, ASSISTANT_SERVER)) as { results: { awaiting_original: number }[] }[];
  return results[0]!.awaiting_original;
}

async function stubShareSheet(page: Page) {
  await page.addInitScript(() => {
    const shared: number[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      shared.push(data?.files?.length ?? 0);
    };
  });
}

test("a photo shows from its small copies while its original is held back, and saves once the original arrives", async ({ page }) => {
  const token = addEvent("Held");
  await stubShareSheet(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photos/*/original", async (route) => {
    if (!isOriginalPost(route.request())) return route.continue();
    await gate;
    return route.continue();
  });
  await page.goto(`/e/${token}`);
  await joinAs(page, `Sam ${RUN}`);
  const held = page.waitForRequest(isOriginalPost);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  const photoId = (await held).url().split("/").at(-2)!;

  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  await expect(page.locator("#status")).toHaveText("Sending full-size copies (1 left)");
  expect(awaitingOriginal(photoId)).toBe(1);

  await page.locator("#grid button.open").first().click();
  await page.locator("#download").click();
  await expect(page.locator("#toast")).toHaveText("Full size still arriving.");
  expect(await page.evaluate(() => (window as unknown as { shared: number[] }).shared)).toEqual([]);

  const arrived = page.waitForResponse((response) => isOriginalPost(response.request()));
  release();
  expect((await arrived).status()).toBe(200);
  await expect(page.locator("#status")).toHaveText("All 1 uploaded");
  expect(awaitingOriginal(photoId)).toBe(0);

  await page.locator("#download").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: number[] }).shared)).toEqual([1]);
});

test("a reload while the original is failing sends only the original, not the photo again", async ({ page }) => {
  const token = addEvent("Reload");
  let isFailing = true;
  let firstSteps = 0;
  let originals = 0;
  await page.route("**/photos/*/original", (route) => {
    if (!isOriginalPost(route.request())) return route.continue();
    if (isFailing) return route.abort();
    originals++;
    return route.continue();
  });
  await page.route("**/photos**", (route) => {
    if (isFirstStep(route.request())) firstSteps++;
    return route.fallback();
  });
  await page.goto(`/e/${token}`);
  await joinAs(page, `Rae ${RUN}`);
  const failed = page.waitForRequest(isOriginalPost);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  const photoId = (await failed).url().split("/").at(-2)!;
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  expect(firstSteps).toBeGreaterThan(0);

  firstSteps = 0;
  const arrived = page.waitForResponse((response) => isOriginalPost(response.request()) && response.status() === 200);
  await page.reload();
  isFailing = false;
  await arrived;

  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  expect(firstSteps).toBe(0);
  expect(originals).toBe(1);
  expect(awaitingOriginal(photoId)).toBe(0);
  expect((await page.request.get(`/e/${token}/photos/${photoId}/original`)).status()).toBe(200);
});
