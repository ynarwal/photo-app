import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test("host copies an event link from the list, and expired events have no button", async ({ browser }) => {
  const sessionToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
  const email = `copyrow-${RUN}@example.com`;
  const liveToken = randomBytes(16).toString("hex");
  const expiredToken = randomBytes(16).toString("hex");
  const now = Date.now();
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${now + 3600_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('${email}', 'Live ${RUN}', '2099-01-15', '${liveToken}', ${now}, ${now + 30 * 86400_000})`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('${email}', 'Gone ${RUN}', '2099-01-16', '${expiredToken}', ${now - 100 * 86400_000}, ${now - 1000})`);

  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
  await context.addCookies([{ name: "session", value: sessionToken, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host");

  const expired = host.locator(".row-wrap", { hasText: `Gone ${RUN}` });
  await expect(expired).toBeVisible();
  await expect(expired.getByRole("button")).toHaveCount(0);

  const copyLink = host.getByRole("button", { name: `Copy link for Live ${RUN}` });
  await expect(copyLink).toHaveText("Copy link");
  await copyLink.click();
  await expect(host.getByRole("status")).toHaveText("Link copied");
  const copied = await host.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(new RegExp(`/e/${liveToken}$`));
  await expect(host).toHaveURL(/\/host$/);
});

test("the Copy link button stays on one line and clear of the event's words, on small phones and in the wide layout", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "The long awaited wedding of Alexandra and Maximilian", photos: 12, settings: `expires_at = ${Date.now() + 5 * 86400_000}` });
  runSql(`UPDATE photos SET approved = 0 WHERE event_id = ${id}`);
  for (const width of [320, 375, 1280]) {
    await host.setViewportSize({ width, height: 740 });
    await host.goto("/host");
    const row = host.locator(".row-wrap");
    const button = row.getByRole("button", { name: /^Copy link for/ });
    await expect(button).toHaveText("Copy link");
    await expect(row.locator(".waiting")).toHaveText("12 waiting");
    const layout = await row.evaluate((el) => {
      const copy = el.querySelector(".copy-row")!;
      const box = copy.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(copy.querySelector("span")!);
      const isUnderButton = (line: Element) => {
        const rect = line.getBoundingClientRect();
        return rect.right > box.left && rect.left < box.right && rect.bottom > box.top && rect.top < box.bottom;
      };
      return {
        covered: [...el.querySelectorAll(".text > *")].filter(isUnderButton).map((line) => line.textContent),
        lines: words.getClientRects().length,
        isTextInside: words.getBoundingClientRect().width < box.width,
        tapHeight: parseFloat(getComputedStyle(copy, "::after").height),
      };
    });
    const isIconOnly = width < 360;
    await expect(button.locator("svg")).toBeVisible({ visible: isIconOnly });
    expect(layout, `at ${width}px`).toMatchObject({ covered: [], lines: isIconOnly ? 0 : 1, isTextInside: true });
    expect(layout.tapHeight, `at ${width}px`).toBeGreaterThanOrEqual(44);
  }
});
