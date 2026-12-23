import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { addClip, createPaidEvent, signedInHost } from "./clips";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the slideshow plays a video without sound and moves on when it ends", async ({ browser, page }) => {
  test.setTimeout(90_000);
  const host = await signedInHost(browser, `clip-show-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Clip show ${RUN}`);
  await page.goto(path);
  await joinAs(page, "Alma");
  await addClip(page, path);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("#grid button.open:not([data-clip])")).toHaveCount(1);

  await host.goto(`${path}/slideshow`);
  const playing = host.locator("#stage video.on");
  await expect(playing).toBeVisible({ timeout: 30_000 });
  expect(await playing.evaluate((el) => (el as HTMLVideoElement).muted)).toBe(true);
  await expect.poll(() => playing.evaluate((el) => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  await expect(host.locator("#stage img.on")).toBeVisible({ timeout: 15_000 });
  await expect(playing).toHaveCount(0);
});

test("the host watches a video before approving it, and nobody else sees it until then", async ({ browser, page }) => {
  const host = await signedInHost(browser, `clip-review-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Clip review ${RUN}`);
  const hostPage = host.url();
  runSql(`UPDATE events SET approval_required = 1 WHERE share_token = '${path.split("/").pop()}'`);
  await page.goto(path);
  await joinAs(page, "Alma");
  const id = await addClip(page, path);
  const stranger = await browser.newContext();
  expect((await stranger.request.get(`${path}/photos/${id}/clip`)).status()).toBe(404);

  await host.goto(hostPage);
  await host.getByRole("button", { name: "View video by Alma" }).click();
  const player = host.locator("#review-clip");
  await expect(player).toBeVisible();
  await expect(host.locator("#review-photo")).toBeHidden();
  await player.evaluate((el) => (el as HTMLVideoElement).play());
  await expect.poll(() => player.evaluate((el) => (el as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  await host.locator("#review-approve").getByRole("button", { name: "Approve" }).click();
  await expect.poll(async () => (await stranger.request.get(`${path}/photos/${id}/clip`)).status()).toBe(200);
});

test("selecting a video asks to delete a video, and never offers to share it", async ({ browser, page }) => {
  const host = await signedInHost(browser, `clip-select-${RUN}@example.com`);
  const path = await createPaidEvent(host, `Clip select ${RUN}`);
  await page.goto(path);
  await joinAs(page, "Alma");
  await addClip(page, path);
  await host.goto(path);
  await host.locator("#select-toggle").click();
  await host.locator("#grid button.open").click();
  await expect(host.locator("#viewer")).toBeHidden();
  await expect(host.locator("#selected-share")).toBeHidden();
  await host.locator("#selected-delete").click();
  await expect(host.locator("#bulk-delete-title")).toHaveText("Delete 1 video? This can’t be undone.");
});
