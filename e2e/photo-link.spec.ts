import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a photo link opens the viewer on that photo", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'plink-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Photo link ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const id = (await page.locator("button.open").first().getAttribute("data-id"))!;

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator("button.open").first().click();
  await page.getByRole("button", { name: "Copy link to photo" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${BASE_URL}${path}#photo-${id}`);

  await page.goto("about:blank");
  await page.goto(copied);
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Cleo");

  await page.goto("about:blank");
  await page.goto(`${path}#photo-${randomBytes(16).toString("hex")}`);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator("#viewer")).not.toBeVisible();
});

test("a photo link still lets a guest who has used the tabs before move to the next photo", async ({ browser, page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('plink-tabs-${RUN}@example.com', 'Link tabs ${RUN}', '2027-01-15', '${token}', ${Date.now()})`);
  const path = `/e/${token}`;
  const other = await browser.newPage();
  for (const [guest, name] of [[page, "Cleo"], [other, "Dan"]] as const) {
    await guest.goto(path);
    await joinAs(guest, name);
    const stored = guest.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `${path}/photos`);
    await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
    expect((await stored).ok()).toBe(true);
  }
  await page.locator('#tabs .tab[data-album="mine"]').click();
  await expect(page).toHaveURL(/mine=1/);
  await page.locator('#tabs .tab[data-album=""]').click();
  await expect(page).not.toHaveURL(/mine=1/);
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  const newest = (await page.locator("#grid button.open").first().getAttribute("data-id"))!;

  await page.goto("about:blank");
  await page.goto(`${path}#photo-${newest}`);
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Dan");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("body.switching")).toHaveCount(0);
  await page.locator("#next").dispatchEvent("click");
  await expect(page.locator("#who")).toHaveText("Cleo");
});
