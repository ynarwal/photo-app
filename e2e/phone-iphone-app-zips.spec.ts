import { addPhotos, closeHomeScreenOffer, createEvent, fingerprints, JOURNEY_TIMEOUT_MS, savedFile } from "./photo-journey";
import { devices, expect, test, type Page } from "./test";
import { SAFARI_SERVER } from "./worker";
import { zipFiles } from "./zip-files";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(JOURNEY_TIMEOUT_MS);

// The app shows a zip in its own place, with no way back, when the zip's address is under the event's link.
async function saveZipOutsideApp(page: Page, button: string): Promise<Buffer[]> {
  const downloading = page.waitForEvent("download");
  await page.locator(button).click();
  const download = await downloading;
  expect(new URL(download.url()).pathname).toMatch(/^\/download\/[0-9a-f]{32}\.zip$/);
  return zipFiles(await savedFile(download));
}

test("zips from an iPhone's Home Screen app open outside the app", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const path = createEvent(SAFARI_SERVER);
  await closeHomeScreenOffer(page);
  const originals = fingerprints((await addPhotos(page, path)).map((shot) => shot.buffer));

  await page.reload();
  await page.locator("#download-all").click();
  expect(fingerprints(await saveZipOutsideApp(page, "#download-start"))).toEqual(originals);

  await page.goto(path);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("#grid button.open").first().click();
  const [selected, ...others] = fingerprints(await saveZipOutsideApp(page, "#selected-download"));
  expect(others).toEqual([]);
  expect(originals).toContain(selected);
});
