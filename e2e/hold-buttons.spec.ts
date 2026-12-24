import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "./test";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test.use({ viewport: { width: 390, height: 710 }, hasTouch: true, isMobile: true });

async function expectNoSelection(page: Page, buttons: string[]): Promise<void> {
  for (const button of buttons) {
    const selectable = await page.locator(button).evaluate((el) => getComputedStyle(el).userSelect);
    expect(selectable, button).toBe("none");
  }
}

// Playwright can't hold a finger down the way an iPhone needs to start a selection, so this asks for one.
test("holding a button on the event page or an open photo selects no text", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('hold-${RUN}@example.com', 'Hold ${RUN}', '2027-01-15', '${token}', ${Date.now()});
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${randomBytes(4).toString("hex")}-0000-4000-8000-000000000001', id, 'Dan', 'image/jpeg', 1000 FROM events WHERE share_token = '${token}'`,
  );
  await page.goto(`/e/${token}`);
  await expect(page.locator("#add")).toBeVisible();

  await expectNoSelection(page, ["#add", "#camera", "#me", "#download-all"]);

  await page.locator("button.open").click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expectNoSelection(page, ["#close", "#comments-btn", "#like-full", "#report", "#download"]);
});
