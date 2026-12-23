import { addClip, addPhotoWhileClipWaits, CLIP_TIMEOUT_MS, CLIPS, playThenMoveOnAndClose, refuseLongClip } from "./clip-journey";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Desktop Firefox"] });
test.setTimeout(CLIP_TIMEOUT_MS);

for (const clip of CLIPS) {
  test(`${clip.title} added in Firefox reaches the event`, async ({ page }) => {
    await addClip(page, HTTP_SERVER, clip);
  });
}

test("a video over 30 seconds is refused in Firefox, and says to trim it", async ({ page }) => {
  await refuseLongClip(page, HTTP_SERVER);
});

test("photos keep uploading in Firefox while a video is being got ready", async ({ page }) => {
  await addPhotoWhileClipWaits(page, HTTP_SERVER);
});

test("a video opens, plays and gives way to the next one in Firefox", async ({ page }) => {
  await playThenMoveOnAndClose(page, HTTP_SERVER);
});
