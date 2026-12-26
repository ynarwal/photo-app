import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page, type Route } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const TRIES_BEFORE_GIVING_UP = 7;
const LONGEST_RETRY_MS = 30_000;

async function createEvent(browser: Browser, name: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'signal-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  await context.close();
  return new URL(link).pathname;
}

async function sendFiles(page: Page, type: "drop" | "paste", png: Buffer): Promise<void> {
  await page.evaluate(
    ({ type, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], `${type}.png`, { type: "image/png" }));
      const init = { bubbles: true, cancelable: true };
      if (type === "paste") {
        document.body.dispatchEvent(new ClipboardEvent("paste", { ...init, clipboardData: data }));
        return;
      }
      document.body.dispatchEvent(new DragEvent("dragover", { ...init, dataTransfer: data }));
      document.body.dispatchEvent(new DragEvent("drop", { ...init, dataTransfer: data }));
    },
    { type, base64: png.toString("base64") },
  );
}

test("a photo that gave up uploads by itself when the signal returns, and counts as failed once", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal restart");
  let tries = 0;
  let failuresReported = 0;
  await page.route("**/photos", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    tries++;
    return route.abort();
  });
  await page.route("**/upload-failed", (route) => {
    failuresReported++;
    return route.continue();
  });
  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);

  const failedTile = page.locator('.uploading[data-state="failed"]');
  const tryUntilGivenUp = async () => {
    const before = tries;
    for (let done = 1; done < TRIES_BEFORE_GIVING_UP; done++) {
      await expect.poll(() => tries).toBe(before + done);
      await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1);
      await expect(page.locator("#status")).toHaveText("1 photo waiting for signal");
      await page.clock.fastForward(LONGEST_RETRY_MS);
    }
  };
  await tryUntilGivenUp();
  await expect(failedTile).toHaveCount(1);
  await expect(page.locator("#status")).toHaveText("1 didn’t upload, tap to retry");
  await expect.poll(() => failuresReported).toBe(1);

  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(failedTile).toHaveCount(0);
  await expect.poll(() => tries).toBe(TRIES_BEFORE_GIVING_UP + 1);

  await page.unroute("**/photos");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  expect(failuresReported).toBe(1);
});

test("photos the server refused stay put when the signal returns", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal refused");
  let isRefusing = true;
  await page.route("**/photos", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (isRefusing) return route.fulfill({ status: 400, body: "Not allowed" });
    return route.abort();
  });
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(1);
  isRefusing = false;

  await page.context().setOffline(true);
  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#status")).toHaveText("1 photo waiting for signal");
  await page.context().setOffline(false);
  await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1);
  await expect(page.locator('.uploading[data-state="failed"]')).toHaveCount(1);
});

test("a tapped tab is selected at once on a slow signal, and tapping the old tab goes back to it", async ({ browser, page }) => {
  const path = await createEvent(browser, "Slow tabs");
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  const all = page.locator('#tabs .tab[data-album=""]');
  const mine = page.locator('#tabs .tab[data-album="mine"]');

  let asked = 0;
  await page.route("**/*fragment=1*", () => {
    asked++;
  });
  await mine.click();
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await mine.click();
  expect(asked).toBe(1);

  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(mine).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("body.switching")).toHaveCount(0);

  await page.unroute("**/*fragment=1*");
  await mine.click();
  await expect(page).toHaveURL(/mine=1/);
});

test("switching tabs or sorting with no signal keeps the photos on screen", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal tabs");
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });

  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Mine" }).click();
  await expect(page.locator("#toast")).toHaveText("Couldn’t load the photos. Try again.");
  await expect(page).not.toHaveURL(/mine=1/);
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.locator('#tabs .tab[data-album=""]')).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByLabel("Oldest", { exact: true }).click();
  await expect(page.locator('#view input[value="newest"]')).toBeChecked();
  await expect(page.locator("#grid button.open")).toHaveCount(1);

  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Mine" }).click();
  await expect(page).toHaveURL(/mine=1/);
  await expect(page.locator("#toast")).toBeHidden();
});

test("a tab still leaves for the server's page when the link was revoked", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal revoked");
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });

  runSql(`UPDATE events SET share_token = '${randomBytes(16).toString("hex")}' WHERE share_token = '${path.slice("/e/".length)}'`);
  await page.getByRole("button", { name: "Mine" }).click();
  await expect(page.getByText("Link not working")).toBeVisible();
});

test("a dropped photo asks for a name, then uploads, and so does a pasted one", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal drop");
  await page.goto(path);
  await sendFiles(page, "drop", distinct(PNG));
  const sheet = page.locator("#name-sheet");
  await expect(sheet).toBeVisible();
  await expect(page.locator(".uploading")).toHaveCount(0);
  await sheet.getByLabel("Your name").fill("Cleo");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });

  await page.waitForFunction(() => !history.state?.sheet);
  await sendFiles(page, "paste", distinct(PNG));
  await expect(page.locator("#grid button.open")).toHaveCount(2, { timeout: 15_000 });
});

test("dropping photos adds nothing where guests can only look", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal view only");
  runSql(`UPDATE events SET just_me = 1 WHERE share_token = '${path.slice("/e/".length)}'`);
  await page.goto(path);
  await expect(page.locator("#add")).toBeHidden();
  await sendFiles(page, "drop", distinct(PNG));
  await expect(page.locator("#drop-hint")).toBeHidden();
  await expect(page.locator("#name-sheet")).not.toBeVisible();
  await expect(page.locator(".uploading")).toHaveCount(0);
});

test("the offline page keeps its styles", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal offline page");
  await page.goto(path);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await page.context().setOffline(true);
  await page.goto(path);
  await expect(page.getByText("Your photos will upload when you’re back online and open the event again.")).toBeVisible();
  await expect(page.locator("main .home")).toHaveCSS("border-radius", "3px");
  await expect.poll(() => page.evaluate(() => [...document.fonts].some((font) => font.family.includes("Albert") && font.status === "loaded"))).toBe(true);
});

test("a photo that starts uploading again while its sheet is open can't be removed or retried from it", async ({ browser, page }) => {
  const path = await createEvent(browser, "Signal sheet");
  let tries = 0;
  let isSignalBack = false;
  const held: Route[] = [];
  await page.route("**/photos", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    tries++;
    if (!isSignalBack) return route.abort();
    held.push(route);
  });
  await page.clock.install();
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  for (let done = 1; done < TRIES_BEFORE_GIVING_UP; done++) {
    await expect.poll(() => tries).toBe(done);
    await expect(page.locator('.uploading[data-state="retrying"]')).toHaveCount(1);
    await page.clock.fastForward(LONGEST_RETRY_MS);
  }
  await page.locator('.uploading[data-state="failed"] button.local').click();
  await expect(page.locator("#unsent-remove")).toBeVisible();
  await expect(page.locator("#unsent-retry")).toBeVisible();

  isSignalBack = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => held.length).toBe(1);
  await expect(page.locator("#unsent-remove")).toBeHidden();
  await expect(page.locator("#unsent-retry")).toBeHidden();
  await expect(page.locator("#unsent-reason")).toContainText("Not shared yet");

  await held[0]!.continue();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator("#upload-sheet")).toBeHidden();
  await expect(page.locator(".uploading")).toHaveCount(0);
  expect(tries).toBe(TRIES_BEFORE_GIVING_UP + 1);
});
