import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const THUMB = /\/photos\/[0-9a-f-]+\/thumb(\?|$)/;

test("a guest's just-uploaded photo stays in the grid while its thumbnail fails, until the thumbnail loads", async ({ page }) => {
  test.setTimeout(90_000);
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('own-${RUN}@example.com', 'Own ${RUN}', '2027-01-15', '${token}', ${Date.now()})`);

  let failing = true;
  let thumbRequests = 0;
  await page.route(THUMB, (route) => {
    thumbRequests += 1;
    return failing ? route.abort() : route.continue();
  });

  await page.goto(`/e/${token}`);
  await joinAs(page, "Dana");
  await page.locator("#pick").setInputFiles("e2e/photos/photo.png");

  const tile = page.locator("#grid figure:not(.uploading) button.open");
  await expect(tile).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => thumbRequests, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);

  await expect(tile).toBeVisible();
  const box = await tile.boundingBox();
  expect(box!.width).toBeGreaterThan(50);
  expect(Math.abs(box!.height - box!.width)).toBeLessThan(1);
  await expect(tile).toHaveCSS("background-image", /^url\("blob:/);
  const shownSize = await tile.evaluate(async (button) => {
    const url = getComputedStyle(button).backgroundImage.slice(5, -2);
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    return picture.naturalWidth;
  });
  expect(shownSize).toBeGreaterThan(0);

  failing = false;
  await expect(tile.locator("img.thumb.loaded")).toHaveCount(1, { timeout: 40_000 });
  await expect(tile).toHaveCSS("background-image", "none");
  expect(await tile.locator("img.thumb").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
