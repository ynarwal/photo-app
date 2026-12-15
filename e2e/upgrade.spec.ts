import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("the host of a free event sees the Upgrade button and every paid tier", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'upgrade-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Upgrade party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeHidden();
  await host.getByRole("button", { name: /^Upgrade/ }).click();
  await expect(sheet).toBeVisible();
  const tiers = sheet.locator("button.tier");
  await expect(tiers).toHaveText([/Up to 25 guests\s*\$2\.49/, /Up to 50 guests\s*\$7\.49/, /Up to 100 guests\s*\$17\.49/, /Up to 250 guests\s*\$44\.99/, /Up to 500 guests\s*\$69\.99/]);
  for (const tier of await tiers.all()) expect((await tier.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("the host of a 25-guest event sees only bigger tiers, priced at the difference", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'upgrade-paid-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Paid upgrade party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/").pop()}`);
  await host.reload();

  await host.getByRole("button", { name: /^Upgrade/ }).click();
  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("button.tier")).toHaveText([/Up to 50 guests\s*\$5\.00/, /Up to 100 guests\s*\$15\.00/, /Up to 250 guests\s*\$42\.50/, /Up to 500 guests\s*\$67\.50/]);
  await context.close();
});
