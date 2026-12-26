import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const SLOW_AFTER_MS = 15_000;

async function createEvents(browser: Browser, names: string[]): Promise<string[]> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'unsent-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const paths: string[] = [];
  for (const name of names) {
    await host.goto("/host/new");
    await host.getByLabel("Event name").fill(name);
    await host.getByLabel("Date").fill(TODAY);
    await host.getByRole("button", { name: "Create event" }).click();
    const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
    paths.push(new URL(link).pathname);
  }
  return paths;
}

test("a picked photo is in the grid at full strength with a cloud icon, and stays after a reload and resumes by itself", async ({ browser, page }) => {
  const [first, second] = await createEvents(browser, [`Unsent one ${RUN}`, `Unsent two ${RUN}`]);

  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.goto(first!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  const tiles = page.locator("#grid .uploading");
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first().locator("img")).toHaveCSS("opacity", "1");
  await expect(tiles.first().locator("img")).toHaveCSS("transform", "matrix(0.82, 0, 0, 0.82, 0, 0)");
  await expect(tiles.first().getByRole("img", { name: "Uploading" })).toBeVisible();
  await expect(page.locator("#upload-sheet")).not.toBeVisible();

  await tiles.first().locator("button.local").click();
  await expect(page.locator("#upload-sheet")).toBeVisible();
  await expect(page.locator("#unsent-img")).toBeVisible();
  await expect(page.locator("#unsent-retry")).toBeHidden();
  await page.locator("#upload-close").click();
  await page.waitForFunction(() => !history.state?.sheet);

  await page.unroute("**/photos");
  await page.reload();
  await expect(page.locator("#grid .uploading, #grid button.open")).toHaveCount(2);
  await expect(page.locator("#grid button.open")).toHaveCount(2, { timeout: 15_000 });
  await expect(page.locator(".uploading")).toHaveCount(0);

  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.locator("#pick").setInputFiles([{ name: "c.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator(".uploading")).toHaveCount(1);
  await page.goto(second!);
  await expect(page.locator(".uploading")).toHaveCount(0);
});

test("a photo the server rejects shows as failed on its tile with Retry and Remove, and no sheet opens by itself", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent reject ${RUN}`]);
  let reject = true;
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST" && reject) return route.fulfill({ status: 400, body: "Not allowed" });
    return route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "b.png", mimeType: "image/png", buffer: PNG },
  ]);

  const failedTiles = page.locator('.uploading[data-state="failed"]');
  await expect(failedTiles).toHaveCount(2);
  await expect(failedTiles.first().getByRole("img", { name: "Didn’t upload" })).toBeVisible();
  await expect(page.locator("#upload-sheet")).not.toBeVisible();
  await expect(page.locator("#status")).toContainText("2 didn’t upload, tap to retry");

  await failedTiles.first().locator("button.local").click();
  await expect(page.locator("#unsent-reason")).toContainText("Not allowed");
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".uploading")).toHaveCount(1);
  await expect(page.locator("#status")).toContainText("1 didn’t upload, tap to retry");

  reject = false;
  await page.locator("#status button").click();
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.locator(".uploading")).toHaveCount(0);
});

test("a photo waiting to retry uploads at once when the page becomes visible again", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent visible ${RUN}`]);
  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1);

  await page.unroute("**/photos");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 1500 });
});

test("a photo refused for the hourly limit shows the server's message and can be retried", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent limit ${RUN}`]);
  const message = "You've added 500 photos in the last hour. Please wait a little and try again.";
  let limited = true;
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST" && limited) return route.fulfill({ status: 429, body: message });
    return route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);

  const failedTile = page.locator('.uploading[data-state="failed"]');
  await expect(failedTile).toHaveCount(1);
  await expect(page.locator("#status")).toHaveText("1 photo waiting. You’ve added the most allowed in an hour, so it’ll be sent by itself later.");
  await failedTile.locator("button.local").click();
  await expect(page.locator("#unsent-reason")).toContainText(message);
  expect((await page.locator("#unsent-reason").textContent())!.match(/try again/gi)).toHaveLength(1);
  await expect(page.locator("#unsent-retry")).toBeVisible();
  await page.locator("#upload-close").click();

  limited = false;
  await page.locator("#status button").click();
  await expect(page.locator("#grid button.open")).toHaveCount(1);
});

test("photos picked while offline stay in the grid and upload by themselves when the network is back", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent offline ${RUN}`]);
  await page.goto(path!);
  await joinAs(page, "Cleo");

  await page.context().setOffline(true);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator(".uploading")).toHaveCount(1);
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(0);

  await page.context().setOffline(false);
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator(".uploading")).toHaveCount(0);
});

test("a file the browser can't read says why, offers Remove without Retry, isn't counted in the retry button and shows no broken image", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent unreadable ${RUN}`]);
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "IMG_0004.HEIC", mimeType: "image/heic", buffer: Buffer.from("not really a photo") },
    { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
  ]);

  const failedTiles = page.locator('.uploading[data-state="failed"]');
  await expect(failedTiles).toHaveCount(2);
  await expect(page.locator("#status button")).toHaveCount(0);
  await expect(page.locator("#status")).toContainText("2 photos can’t be uploaded");
  await expect(page.locator("#status")).not.toContainText("retry");

  const heic = failedTiles.filter({ hasText: "IMG_0004.HEIC" });
  await expect(heic.locator("img")).toBeHidden();
  await expect(heic.locator(".filename")).toBeVisible();
  await heic.locator("button.local").click();
  await expect(page.locator("#unsent-reason")).toContainText("This browser can’t open IMG_0004.HEIC. Try again from your phone’s camera roll.");
  await expect(page.locator("#unsent-reason")).not.toContainText("isn’t an image");
  await expect(page.locator("#unsent-retry")).toBeHidden();
  await expect(page.locator("#unsent-img")).toBeHidden();
  await page.getByRole("button", { name: "Remove" }).click();

  await expect(page.locator(".uploading")).toHaveCount(1);
  await expect(page.locator("#status")).toContainText("1 photo can’t be uploaded");
});

test("an unreadable file doesn't count in the retry button next to a retryable failure", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent mixed ${RUN}`]);
  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 400, body: "Nope" }) : route.continue()));
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "IMG_0004.HEIC", mimeType: "image/heic", buffer: Buffer.from("nope") },
  ]);
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(2);
  await expect(page.locator("#status button")).toHaveText("1 didn’t upload, tap to retry");
  await page.locator('.uploading[data-state="failed"]').filter({ hasText: "a.png" }).locator("button.local").click();
  await expect(page.locator("#unsent-retry")).toBeVisible();
});

test("uploads run two at a time, never three", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent parallel ${RUN}`]);
  let inFlight = 0;
  let mostInFlight = 0;
  await page.route("**/photos", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    inFlight++;
    mostInFlight = Math.max(mostInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    inFlight--;
    return route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(
    ["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: distinct(PNG) })),
  );
  await expect(page.locator("#grid button.open")).toHaveCount(4, { timeout: 20_000 });
  expect(mostInFlight).toBe(2);
});

test("leaving the page is warned about while uploads are pending and not after", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent leave ${RUN}`]);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photos", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await gate;
    return route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#status")).toContainText("Uploading 1 of 1");
  expect(await page.evaluate(() => typeof window.onbeforeunload)).toBe("function");

  release();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  expect(await page.evaluate(() => window.onbeforeunload)).toBeNull();
});

test("an upload with no progress for 15 seconds says the connection is slow, then recovers", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const [path] = await createEvents(browser, [`Unsent slow ${RUN}`]);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photos", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await gate;
    return route.continue();
  });
  await page.clock.install();
  await page.goto(path!);
  await joinAs(page, "Cleo");
  const posted = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/photos"));
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#status")).toContainText("Uploading 1 of 1");
  await posted;
  await page.clock.fastForward(SLOW_AFTER_MS);
  await expect(page.locator("#status")).toHaveText("Slow connection. Your photos will keep trying.", { timeout: 25_000 });

  release();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
});

test("an upload that makes no progress is aborted and shows as retrying", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent stall ${RUN}`]);
  await page.addInitScript(() => {
    (window as unknown as { uploadStallMs: number }).uploadStallMs = 1500;
  });
  let hang = true;
  await page.route("**/photos", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (hang) return new Promise<void>(() => {});
    return route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1, { timeout: 15_000 });

  hang = false;
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
});

test("a network failure retries by itself without giving up", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent retry ${RUN}`]);
  let failures = 1;
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST" && failures-- > 0) return route.abort();
    return route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator(".uploading")).toHaveCount(0);
});

test("after a reload, restored HEIC photos upload without the HEIC decoder", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent copies ${RUN}`]);
  let decoderRequests = 0;
  await page.route("**/assets/heic.*.js", (route) => {
    decoderRequests += 1;
    return route.fulfill({
      contentType: "text/javascript",
      body: `export async function decodeHeic() {
        const pixels = new Uint8ClampedArray(8 * 8 * 4).fill(200);
        return new ImageData(pixels, 8, 8);
      }`,
    });
  });
  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "IMG_0010.HEIC", mimeType: "", buffer: Buffer.from("not really heic") }]);
  await expect(page.locator("#grid .uploading img")).toHaveJSProperty("complete", true);

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open("photo-app-unsent", 1);
            open.onsuccess = () => {
              const all = open.result.transaction("unsent").objectStore("unsent").getAll();
              all.onsuccess = () => resolve(all.result.length === 1 && Boolean(all.result[0].prepared));
            };
          }),
      ),
    )
    .toBe(true);
  expect(decoderRequests).toBe(1);

  await page.unroute("**/photos");
  await page.reload();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator(".uploading")).toHaveCount(0);
  expect(decoderRequests).toBe(1);
});

test("a HEIC photo that keeps failing to send is converted once, not again for every try", async ({ browser, page }) => {
  const [path] = await createEvents(browser, [`Unsent reuse ${RUN}`]);
  const FAILED_TRIES = 3;
  let decodes = 0;
  let tries = 0;
  await page.route("**/__decode", (route) => {
    decodes += 1;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/assets/heic.*.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export async function decodeHeic() {
        await fetch("${BASE_URL}/__decode");
        return new ImageData(new Uint8ClampedArray(8 * 8 * 4).fill(120), 8, 8);
      }`,
    }),
  );
  await page.route("**/photos", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    tries += 1;
    return tries <= FAILED_TRIES ? route.abort() : route.continue();
  });
  await page.goto(path!);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "IMG_0011.HEIC", mimeType: "", buffer: Buffer.from("not really heic either") }]);

  for (let failed = 1; failed <= FAILED_TRIES; failed++) {
    await expect.poll(() => tries).toBe(failed);
    await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  }
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  expect(tries).toBe(FAILED_TRIES + 1);
  expect(decodes).toBe(1);
});
