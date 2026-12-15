import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("the slideshow sheet shows the slideshow URL and a QR code", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'ssdev-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Screen party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  // The slideshow comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE host_email = 'ssdev-${RUN}@example.com'`);
  await host.reload();

  await host.getByRole("button", { name: "Slideshow", exact: true }).click();
  const row = host.locator("#slideshow-sheet #slideshow-device");
  await expect(row.locator(".slideshow-qr svg")).toBeVisible();
  const href = await host.locator("#slideshow").getAttribute("href");
  await expect(row.locator(".slideshow-url")).toContainText(`${href}`.replace(/^\/e\//, "/e/"));
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
