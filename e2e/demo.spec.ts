import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

const SAMPLE_PHOTO_COUNT = 15;

test("a visitor taps Try the sample on the landing page and sees the sample grid", async ({ page }) => {
  await page.goto("/");
  await page.locator(".hero-try").getByRole("link", { name: "Try the sample" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("heading", { name: "Maya & Theo’s wedding" })).toBeVisible();
  await expect(page.locator("#grid button.open")).toHaveCount(SAMPLE_PHOTO_COUNT);
  const firstImage = page.locator("#grid button.open img").first();
  await expect(firstImage).toBeVisible();
  expect(await firstImage.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the phone preview on the landing page opens the sample event", async ({ page }) => {
    await page.goto("/");
    await page.locator(".table").getByRole("link", { name: "Open the sample event" }).click();
    await expect(page).toHaveURL(/\/demo$/);
  });
});

test("a visitor can open the sample as a trip, and its photos load", async ({ page }) => {
  await page.goto("/demo?kind=trip");
  await expect(page.getByRole("heading", { name: "Lisbon trip" })).toBeVisible();
  await expect(page.locator("#grid button.open")).toHaveCount(8);
  const firstImage = page.locator("#grid button.open img").first();
  await expect(firstImage).toBeVisible();
  expect(await firstImage.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

const PHOTOS_IN_TAB = { Highlights: "003", Ceremony: "004", Mine: "000", Party: "005", "All photos": "015" };

for (const [device, size] of [["phone", { width: 360, height: 740 }], ["computer", { width: 1280, height: 800 }]] as const) {
  test(`every tab of the sample opens with its own photos on a ${device}, without a message or a reload`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/demo");
    await page.evaluate(() => { document.body.dataset.isSamePage = "1"; });
    const tabs = page.locator("#tabs");
    await expect(tabs.getByRole("button")).toHaveText(["All photos", "Mine", "Highlights", "Ceremony", "Party"]);
    for (const [name, count] of Object.entries(PHOTOS_IN_TAB)) {
      const tab = tabs.getByRole("button", { name, exact: true });
      await tab.click();
      await expect(page.locator("#counter")).toHaveText(count);
      await expect(tab).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#grid figure:visible")).toHaveCount(Number(count));
      await expect(page.locator("#toast")).toBeHidden();
    }
    await expect(page.locator("body")).toHaveAttribute("data-is-same-page", "1");
  });
}

test("the sample's shutter opens the picker and shows a pretend upload without sending anything", async ({ page }) => {
  await page.goto("/demo");
  const posts: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") posts.push(request.url()); });
  const counter = page.locator("#counter");
  await expect(counter).toHaveText("015");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add photos" }).click();
  await (await chooser).setFiles({
    name: "mine.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
  });
  await expect(page.locator("#grid .uploading")).toHaveCount(1);
  await expect(page.locator("#grid .uploading .ring")).toBeAttached();
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  await expect(counter).toHaveText("016");
  await expect(page.locator("#grid figure[data-mine='1']")).toHaveCount(1);
  expect(posts).toEqual([]);
  await page.reload();
  await expect(counter).toHaveText("015");
  await expect(page.locator("#grid figure[data-mine='1']")).toHaveCount(0);
});

test("the sample grid ends with a Create an event button that opens sign-in", async ({ page }) => {
  await page.goto("/demo");
  const end = page.locator("#demo-end");
  await end.scrollIntoViewIfNeeded();
  await expect(end).toContainText("That’s the sample. Your event looks like this.");
  await end.getByRole("link", { name: "Create an event" }).click();
  await expect(page.getByRole("dialog", { name: "Create your event" })).toBeVisible();
});

test("a visitor can open a sample photo, read its comments and like it", async ({ page }) => {
  await page.goto("/demo");
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#who")).toHaveText("Priya");
  await expect(page.locator("#comments-btn-count")).toHaveText("2");
  const like = page.locator("#like-full");
  await expect(like.locator(".n")).toHaveText("12");
  await like.locator("svg").click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like.locator(".n")).toHaveText("13");
});

test("the sample's band says Sample event in Label type instead of a date", async ({ page }) => {
  await page.goto("/demo");
  const dateline = page.locator("#dateline");
  await expect(dateline).toContainText("Sample event");
  await expect(dateline).toHaveCSS("text-transform", "none");
  await expect(dateline).not.toContainText(/\d{4}/);
});

test("the sample slideshow plays sample photos with the event name and QR corner", async ({ page }) => {
  await page.goto("/e/demo/slideshow");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator("#join .name")).toHaveText("Maya & Theo’s wedding");
  await expect(page.locator("#join .qr svg")).toBeVisible();
  const photo = page.locator("#stage img.on").first();
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#empty")).toBeHidden();
});
