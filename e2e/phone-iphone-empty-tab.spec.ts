import { createHash, randomBytes } from "node:crypto";
import { joinAs } from "./join";
import { closeHomeScreenOffer } from "./photo-journey";
import { devices, expect, test, type Page } from "./test";
import { runSql, SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PROMPTS = ["The best outfit", "Someone laughing", "The first dance", "A selfie with the couple"];

async function addPhotoFor(page: Page, prompt: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#challenges .challenge", { hasText: prompt }).click();
  await (await chooser).setFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#challenges-tally")).toHaveText(`1 of ${PROMPTS.length} done`);
}

async function expectPressedTabInView(page: Page, name: string) {
  const tab = page.locator("#tabs").getByRole("button", { name, pressed: true });
  await expect(tab).toBeInViewport({ ratio: 1 });
  const isInsideBar = () =>
    tab.evaluate((el) => {
      const bar = el.closest("#tabs")!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return box.left >= bar.left - 1 && box.right <= bar.right + 1;
    });
  await expect.poll(isInsideBar).toBe(true);
}

function eventWithChallenges(hostEmail: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('${hostEmail}', 'Empty tab', '2027-01-15', '${token}', ${Date.now()})`, SAFARI_SERVER.index);
  for (const [i, prompt] of PROMPTS.entries()) {
    runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) SELECT id, '${prompt}', ${Date.now()}, ${i + 1} FROM events WHERE share_token = '${token}'`, SAFARI_SERVER.index);
  }
  return token;
}

test("an album with no photos keeps its tab, message and email link apart", async ({ page }) => {
  const token = eventWithChallenges("empty-tab@example.com");
  await closeHomeScreenOffer(page);
  await page.goto(`/e/${token}`);
  await joinAs(page, "Zed");

  await addPhotoFor(page, "The best outfit");
  await expect(page.locator("#select-toggle")).toBeVisible();
  await expectPressedTabInView(page, "The best outfit");

  await page.locator("#tabs").getByRole("button", { name: "Someone laughing" }).click();
  await expect(page.locator("#empty")).toBeVisible();
  await expectPressedTabInView(page, "Someone laughing");

  const message = (await page.locator("#empty").boundingBox())!;
  const tabs = (await page.locator("#tabs").boundingBox())!;
  const emailLink = (await page.getByRole("button", { name: "Email me when new photos are added" }).boundingBox())!;
  expect(message.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
  expect(emailLink.y).toBeGreaterThanOrEqual(message.y + message.height);
  await page.getByRole("button", { name: "Email me when new photos are added" }).click();
  await expect(page.getByRole("dialog", { name: "New photos by email" })).toBeVisible();
});

test("the tab of an album the host has just made is in view once chosen", async ({ page, context }) => {
  const token = eventWithChallenges("new-tab@example.com");
  const session = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(session).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'new-tab@example.com', ${Date.now() + 3600_000})`, SAFARI_SERVER.index);
  await context.addCookies([{ name: "session", value: session, url: SAFARI_SERVER.url }]);
  await page.goto(`/e/${token}`);

  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByRole("button", { name: "New album" }).click();
  await page.getByLabel("Album name").fill("Speeches");
  await page.getByRole("button", { name: "Create album" }).click();
  // Pressed from script, because Playwright scrolls to a tab before it taps.
  await page.locator("#tabs .tab", { hasText: "Speeches" }).evaluate((tab: HTMLElement) => tab.click());
  await expectPressedTabInView(page, "Speeches");
});
