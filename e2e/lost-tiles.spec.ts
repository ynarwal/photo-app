import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const A_MINUTE_MS = 60_000;
const TRIES_AT_ONCE = 3;

function createEvent(): string {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('tiles@example.com', 'Tiles', '2027-01-15', '${token}', ${Date.now()})`);
  return token;
}

function addPhoto(token: string, name: string): void {
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'tile-${randomBytes(8).toString("hex")}', id, '${name}', 'image/jpeg', ${Date.now()} FROM events WHERE share_token = '${token}'`);
}

const isTileRequest = (url: URL) => url.searchParams.has("ids");

async function loseTiles(page: Page) {
  let lost = 0;
  await page.route(isTileRequest, async (route) => {
    await route.abort();
    lost++;
  });
  return {
    signalReturns: () => page.unroute(isTileRequest),
    async loseTries(tries: number): Promise<void> {
      await expect.poll(async () => {
        await page.clock.runFor(5000);
        return lost;
      }).toBeGreaterThanOrEqual(tries);
    },
  };
}

test("a guest's own photo stays in the grid when the signal drops just after it was sent", async ({ page }) => {
  await page.clock.install();
  await page.goto(`/e/${createEvent()}`);
  await joinAs(page, "Cleo");
  const { signalReturns, loseTries } = await loseTiles(page);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("#status")).toHaveText("Photo uploaded");

  await loseTries(TRIES_AT_ONCE);
  await page.clock.runFor(1000);
  const sent = page.locator("#grid .uploading");
  await expect(sent).toHaveCount(1);
  await expect(sent.getByRole("img", { name: "Uploaded" })).toBeAttached();
  await sent.locator("button.local").click();
  await expect(page.locator("#unsent-reason")).toHaveText("Uploaded. It’s in the album, and opens here once your signal is back.");
  await expect(page.locator("#unsent-retry")).toBeHidden();
  await expect(page.locator("#unsent-remove")).toBeHidden();
  await page.locator("#upload-close").click();

  await signalReturns();
  await page.clock.runFor(A_MINUTE_MS);
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
});

test("new photos that can't be fetched stay behind their button, which says so", async ({ page }) => {
  const token = createEvent();
  addPhoto(token, "Ann");
  await page.clock.install();
  await page.goto(`/e/${token}`);
  const { signalReturns, loseTries } = await loseTiles(page);
  addPhoto(token, "Bob");
  const button = page.locator("#new-photos");
  await page.clock.runFor(A_MINUTE_MS);
  await expect(button).toHaveText("1 new photo");

  await button.click();
  await loseTries(2 * TRIES_AT_ONCE);
  await expect(page.locator("#toast")).toContainText("Couldn’t load the new photos. Check your signal and try again.");
  await expect(button).toBeVisible();
  await expect(page.locator("#grid button.open")).toHaveCount(1);

  await signalReturns();
  await button.click();
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  await expect(button).toBeHidden();
  await expect(page.locator("#toast")).toBeHidden();
});
