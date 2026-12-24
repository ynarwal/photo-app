import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "./test";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

// Chrome shows its bar unless the page cancels this event. A test browser never sends it.
function chromeMayShowItsBar(page: Page): Promise<boolean> {
  return page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })));
}

test("Chrome's install bar never covers the buttons at the bottom of an event", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('banner-${RUN}@example.com', 'Banner ${RUN}', '2027-01-15', '${token}', ${Date.now()})`);

  await page.goto(`/e/${token}`);

  await expect(page.locator("#add")).toBeVisible();
  expect(await chromeMayShowItsBar(page)).toBe(false);
});
