import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const STEP_BACK_DELAY_MS = 500;
const PAGE_LOAD_DELAY_MS = 2000;

type StepBackCall = { stepBackCalled?: boolean };

// The service worker would answer page loads itself, out of reach of page.route.
test.use({ serviceWorkers: "block" });

test("a navigation straight after closing the viewer waits for the viewer's step back to land", async ({ browser, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'settle-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Settle party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("button.open")).toHaveCount(1);

  // A slow runner: the step back lands late, and the next page load is still in flight when it does.
  await page.evaluate((delay) => {
    const back = History.prototype.back;
    History.prototype.back = () => {
      (window as unknown as StepBackCall).stepBackCalled = true;
      setTimeout(() => back.call(history), delay);
    };
  }, STEP_BACK_DELAY_MS);
  await page.route(
    `${BASE_URL}${path}`,
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, PAGE_LOAD_DELAY_MS));
      await route.continue();
    },
    { times: 1 },
  );

  await page.locator("button.open").click();
  await expect(page.locator("#viewer")).toBeVisible();
  await page.locator("#close").click();
  await expect(page.locator("#viewer")).toBeHidden();
  // The viewer steps back from its close event, a moment after it hides.
  await page.waitForFunction(() => (window as unknown as StepBackCall).stepBackCalled);
  await page.goto(path);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#viewer")).toBeHidden();
});
