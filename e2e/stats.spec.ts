import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host sees event stats and a guest does not", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'stats-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Stats party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const hostPage = host.url();
  const path = new URL(await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!)).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page.locator("#stats")).toHaveCount(0);

  await host.goto(hostPage);
  await goToHostPage(host, "Stats");
  await expect(host.getByRole("heading", { name: "Stats", exact: true })).toBeVisible();
  await expect(host.locator("#stat-guests")).toHaveText("1");
  await expect(host.locator("#stat-photos")).toHaveText("2");
  await expect(host.locator("#stats")).toContainText("Top contributors");
  await expect(host.locator("#stats ol.top li")).toHaveText(["Cleo · 2 photos"]);
  await expect(host.locator("#stats svg.hours")).toBeVisible();
  const nowBar = host.locator("#stats .hours .fill.now");
  await expect(nowBar).toHaveCount(1);
  expect(await nowBar.evaluate((el) => [...el.parentNode!.children].filter((c) => c.classList.contains("fill")).indexOf(el))).toBe(await host.evaluate(() => new Date().getHours()));
  await expect(nowBar).toHaveCSS("fill", "rgb(15, 182, 172)");
});

test("tapping the hours chart shows the nearest hour's count", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tap-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ hasTouch: true });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Tap party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();

  await goToHostPage(host, "Stats");
  const chart = host.locator("#stats svg.hours");
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(96);
  await chart.tap({ position: { x: box.width - 2, y: box.height / 2 } });
  await expect(host.locator("#hour-readout")).toHaveText("23:00: 0 photos");
  await chart.tap({ position: { x: 2, y: box.height / 2 } });
  await expect(host.locator("#hour-readout")).toHaveText("00:00: 0 photos");
});
