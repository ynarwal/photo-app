import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("switching to Oldest reverses the grid and the uploader filter narrows it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'sort-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Sort party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  // The second photo is sent only once the first is stored, so the two get different upload times.
  const firstStored = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `${path}/photos`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  expect((await firstStored).ok()).toBe(true);
  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await page.reload();

  const order = () => page.locator("#grid button.open").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
  const newest = await order();
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByLabel("Oldest", { exact: true }).check();
  await expect(page).toHaveURL(/sort=oldest/);
  expect(await order()).toEqual([...newest].reverse());
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove sort: Oldest" })).toBeVisible();
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await expect(page.getByLabel("Oldest", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Close" }).click();
  expect(await order()).toEqual([...newest].reverse());

  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByRole("radio", { name: /^Cleo\b/ }).check();
  await expect(page).toHaveURL(/by=Cleo/);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await page.getByRole("button", { name: "Remove filter: photos by Cleo" }).click();
  await expect(page).not.toHaveURL(/by=/);

  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByLabel("Most liked", { exact: true }).check();
  await expect(page).toHaveURL(/sort=liked/);
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Remove sort: Most liked" })).toBeVisible();
  await expect(page).toHaveURL(/sort=liked/);

  await page.goto(path);
  await page.route("**/*fragment=1*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => {});
  });
  await page.getByRole("button", { name: "Filter and sort" }).click();
  await page.getByLabel("Oldest", { exact: true }).check();
  await expect(page.locator("body.switching")).toHaveCount(1);
  await expect(page.locator("#grid figure").first()).toHaveCSS("opacity", "0.5");
  await expect(page.locator("body.switching")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator("#grid figure").first()).toHaveCSS("opacity", "1");
  await expect(page).toHaveURL(/sort=oldest/);
  await page.unroute("**/*fragment=1*");

  await host.goto(path);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill("Ceremony");
  await host.getByRole("button", { name: "Create album" }).click();
  await expect(host).toHaveURL(/#album-\d+/);
  const albumHash = new URL(host.url()).hash;
  await page.goto(path + albumHash);
  await expect(page.getByRole("button", { name: "Ceremony" })).toHaveAttribute("aria-pressed", "true");
});
