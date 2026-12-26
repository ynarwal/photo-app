import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { BASE_URL, runSql, TODAY } from "./worker";
import { chooseFromMore } from "./viewer-more";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host files a photo into an album from the viewer", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'filing-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Filing party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await host.goto(path);
  await host.getByRole("button", { name: "Filter and sort" }).click();
  await host.getByRole("button", { name: "New album" }).click();
  await host.getByLabel("Album name").fill("Ceremony");
  await host.getByRole("button", { name: "Create album" }).click();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums", "Ceremony"]);

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Add to album" })).toHaveCount(0);

  await host.goto(path);
  await host.locator("#grid button.open").first().click();
  await chooseFromMore(host, "Add to album");
  await host.getByRole("dialog", { name: "Photo" }).getByRole("button", { name: "Ceremony" }).click();
  await expect(host.getByText("Added to album")).toBeVisible();

  await host.waitForFunction(() => !history.state?.sheet);
  await host.reload();
  await host.locator("#tabs .tab", { hasText: "Ceremony" }).click();
  await expect(host.locator("#grid figure:not([hidden])")).toHaveCount(1);

  await host.locator("#grid button.open").first().click();
  await chooseFromMore(host, "Add to album");
  await expect(host.getByRole("dialog", { name: "Photo" }).getByRole("button", { name: "✓ Ceremony" })).toBeVisible();
});

test("an album name on two lines has room above and below it in its button", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Two lines", photos: 1 });
  for (const name of ["Ceremony", "A very long album name that goes on and on for ever"]) {
    runSql(`INSERT INTO albums (event_id, name, created_at) VALUES (${id}, '${name}', 0)`);
  }
  await host.goto(path);
  await host.locator("#grid button.open").click();
  await chooseFromMore(host, "Add to album");
  const roomIn = (name: string) =>
    host.locator("#album-pick-list button", { hasText: name }).evaluate((button) => {
      const text = document.createRange();
      text.selectNodeContents(button);
      const [box, words] = [button.getBoundingClientRect(), text.getBoundingClientRect()];
      return { height: box.height, above: words.top - box.top, below: box.bottom - words.bottom };
    });
  const long = await roomIn("A very long album name");
  expect(long.above).toBeGreaterThanOrEqual(10);
  expect(long.below).toBeGreaterThanOrEqual(10);
  expect((await roomIn("Ceremony")).height).toBe(52);
});
