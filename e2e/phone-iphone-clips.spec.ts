import { addClip, addPhotoWhileClipWaits, CLIP_TIMEOUT_MS, CLIPS, playThenMoveOnAndClose, refuseLongClip } from "./clip-journey";
import { devices, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(CLIP_TIMEOUT_MS);

for (const clip of CLIPS) {
  test(`${clip.title} added on an iPhone reaches the event`, async ({ page }) => {
    await addClip(page, SAFARI_SERVER, clip);
  });
}

test("a video over 30 seconds is refused on an iPhone, and says to trim it", async ({ page }) => {
  await refuseLongClip(page, SAFARI_SERVER);
});

test("photos keep uploading on an iPhone while a video is being got ready", async ({ page }) => {
  await addPhotoWhileClipWaits(page, SAFARI_SERVER);
});

test("a video opens, plays and gives way to the next one on an iPhone", async ({ page }) => {
  await playThenMoveOnAndClose(page, SAFARI_SERVER);
});
