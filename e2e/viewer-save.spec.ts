import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function createEvent(browser: import("@playwright/test").Browser) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'save-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Save party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

async function uploadOne(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("button.open")).toHaveCount(1);
}

test("on a phone that can share files, Download opens the share sheet with the photo", async ({ browser, page }) => {
  const path = await createEvent(browser);
  await page.addInitScript(() => {
    const shared: { count: number; type: string; size: number }[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      const files = data?.files ?? [];
      shared.push({ count: files.length, type: files[0]?.type ?? "", size: files[0]?.size ?? 0 });
    };
  });
  await uploadOne(page, path);
  await page.locator("button.open").first().click();
  await page.locator("#download").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1);
  const shared = await page.evaluate(() => (window as unknown as { shared: { count: number; type: string; size: number }[] }).shared);
  expect(shared[0].count).toBe(1);
  expect(shared[0].type).toBe("image/png");
  expect(shared[0].size).toBeGreaterThan(0);
});

test("on desktop without file sharing, Download still downloads the original", async ({ browser }) => {
  const path = await createEvent(browser);
  const desktop = await browser.newContext({ viewport: { width: 1200, height: 800 }, hasTouch: false, isMobile: false });
  const page = await desktop.newPage();
  await page.addInitScript(() => {
    navigator.canShare = undefined as never;
  });
  await uploadOne(page, path);
  await page.locator("button.open").first().click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#download").click()]);
  expect(download.url()).toMatch(/\/original$/);
});

test("Share in select mode is disabled while the originals load, then opens the share sheet", async ({ browser, page }) => {
  const path = await createEvent(browser);
  await page.addInitScript(() => {
    const shared: number[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      shared.push(data?.files?.length ?? 0);
    };
  });
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photos/*/original", async (route) => {
    await gate;
    await route.continue();
  });
  await uploadOne(page, path);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").first().click();
  const share = page.locator("#selected-share");
  await share.click();
  await expect(share).toBeDisabled();
  await expect(share).toHaveAttribute("aria-busy", "true");
  release();
  await expect(share).toBeEnabled();
  await expect(share).not.toHaveAttribute("aria-busy", "true");
  const shared = await page.evaluate(() => (window as unknown as { shared: number[] }).shared);
  expect(shared).toEqual([1]);
});

test("when the phone refuses the share sheet after the photos load, a second tap shares them at once", async ({ browser, page }) => {
  const path = await createEvent(browser);
  await page.addInitScript(() => {
    const shared: number[] = [];
    let isTapOld = true;
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      if (isTapOld) {
        isTapOld = false;
        throw new DOMException("The tap that asked for this is too old.", "NotAllowedError");
      }
      shared.push(data?.files?.length ?? 0);
    };
  });
  await uploadOne(page, path);
  const originals: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/original")) originals.push(request.url());
  });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").first().click();
  const share = page.locator("#selected-share");
  await share.click();
  await expect(share).toHaveText("Share 1 photo");
  await expect(share).toBeEnabled();
  await expect(page.locator("#toast-message")).not.toHaveText("Couldn’t share the photos. Try again.");
  await share.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: number[] }).shared)).toEqual([1]);
  await expect(share).toHaveText("Share");
  expect(originals).toHaveLength(1);
});

test("sharing six selected photos fetches no more than three originals at once and counts them on the button", async ({ browser, page }) => {
  const path = await createEvent(browser);
  await page.addInitScript(() => {
    const shared: number[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      shared.push(data?.files?.length ?? 0);
    };
  });
  let open = 0;
  let mostOpen = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photos/*/original", async (route) => {
    open += 1;
    mostOpen = Math.max(mostOpen, open);
    await gate;
    const response = await route.fetch();
    open -= 1;
    await route.fulfill({ response });
  });
  await page.goto(path);
  await joinAs(page, "Cleo");
  const files = [1, 2, 3, 4, 5, 6].map((n) => ({ name: `s${n}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("button.open")).toHaveCount(6);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Select all" }).click();
  await expect(page.locator("#selected-count")).toHaveText("6 selected");

  const share = page.locator("#selected-share");
  await share.click();
  await expect(share).toHaveText("Preparing 0 of 6");
  await expect.poll(() => open).toBe(3);
  await expect(share).toHaveText("Preparing 0 of 6");
  expect(open).toBe(3);
  release();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: number[] }).shared)).toEqual([6]);
  expect(mostOpen).toBe(3);
  await expect(share).toHaveText("Share");
  await expect(share).toBeEnabled();
});

test("a finger landing on Save starts the original request before the click", async ({ browser, page }) => {
  const path = await createEvent(browser);
  await page.addInitScript(() => {
    const shared: number[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      shared.push(data?.files?.length ?? 0);
    };
  });
  await uploadOne(page, path);
  await page.locator("button.open").first().click();
  await expect(page.locator("#download")).toBeVisible();
  await expect(page.locator("#viewer")).not.toHaveClass(/flying/);

  let originalRequests = 0;
  await page.route("**/photos/*/original", async (route) => {
    originalRequests += 1;
    await route.continue();
  });
  const box = (await page.locator("#download").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => originalRequests).toBe(1);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: number[] }).shared.length)).toBe(1);
  expect(originalRequests).toBe(1);
});

test("sharing a photo and then saving it use the same original URL, and the saved file keeps its name", async ({ browser, page }) => {
  const path = await createEvent(browser);
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      shared.push(data?.files?.[0]?.name ?? "");
    };
  });
  await uploadOne(page, path);
  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(1);

  const originalUrls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/original")) originalUrls.push(request.url());
  });
  const sharedCount = () => page.evaluate(() => (window as unknown as { shared: string[] }).shared.length);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("button.open").first().click();
  await page.locator("#selected-share").click();
  await expect.poll(sharedCount).toBe(1);

  await page.locator("#select-cancel").click();
  await page.locator("button.open").first().click();
  await page.locator("#download").click();
  await expect.poll(sharedCount).toBe(2);

  expect(new Set(originalUrls).size).toBe(1);
  expect(originalUrls[0]).toMatch(/\/original$/);
  const names = await page.evaluate(() => (window as unknown as { shared: string[] }).shared);
  expect(names[1]).toMatch(/^save-party-.*\.png$/);
  expect(names[0]).toBe(names[1]);
});
