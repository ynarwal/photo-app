import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const NEWS_FIRST = "Priya’s photo is on the big screen. The event has 13 photos.";

function demo(page: Page) {
  const section = page.locator("section.screen-show");
  return {
    section,
    photo: (n: number) => section.getByRole("button", { name: `Send photo ${n} of 4` }),
    onScreen: section.locator(".slides img").last(),
    count: section.locator(".slide-count"),
    news: section.getByRole("status"),
  };
}

async function openDemo(page: Page, path = "/") {
  await page.goto(path);
  const parts = demo(page);
  await parts.section.scrollIntoViewIfNeeded();
  await expect(parts.section.locator(".sender")).not.toHaveAttribute("inert");
  return parts;
}

test("a tap on the phone puts that photo on the big screen with the guest's name", async ({ page }) => {
  const { section, photo, onScreen, count, news } = await openDemo(page);
  await expect(count).toHaveText("012");
  const thumb = await photo(1).locator("img").getAttribute("src");
  await photo(1).tap();
  await expect(onScreen).toHaveAttribute("src", thumb!.replace("/thumb", "/display"));
  await expect(section.locator(".slide-credit")).toHaveText("Priya");
  await expect(count).toHaveText("013");
  await expect(news).toHaveText(NEWS_FIRST);
  await expect(photo(1)).toHaveAttribute("aria-current", "true");
  await expect(photo(4)).toHaveAttribute("aria-current", "false");
  await photo(4).tap();
  await expect(count).toHaveText("013");
  await expect(news).toHaveText("Priya’s photo is back on the big screen.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the keyboard sends a photo too, and each photo is big enough to tap", async ({ page }) => {
  const { photo, count, news } = await openDemo(page);
  await photo(1).focus();
  await page.keyboard.press("Tab");
  await expect(photo(2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(count).toHaveText("013");
  await expect(news).toHaveText(NEWS_FIRST);
  await expect(photo(2)).toBeFocused();
  const box = (await photo(2).boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
});

test("the screen, its name and its phone follow the kind of event in the address", async ({ page }) => {
  const { section, photo, onScreen } = await openDemo(page, "/?for=trip");
  await expect(section.locator(".slide-corner b")).toHaveText("Lisbon trip");
  await expect(section.locator(".sender-name")).toHaveText("Marta’s phone");
  await expect(section.locator(".slide-frame")).toHaveAttribute("href", "/demo?kind=trip");
  await photo(1).tap();
  await expect(onScreen).toHaveAttribute("src", /^\/e\/demo\/trip\/photos\/[0-9a-f-]+\/display$/);
});

test("sending a photo saves nothing and posts nothing", async ({ page }) => {
  const { photo, count } = await openDemo(page);
  const methods: string[] = [];
  page.on("request", (request) => methods.push(request.method()));
  await photo(1).tap();
  await expect(count).toHaveText("013");
  expect(methods.filter((method) => method !== "GET")).toEqual([]);
  await page.reload();
  await expect(count).toHaveText("012");
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the photo fades in and never zooms", async ({ page }) => {
    const { photo, onScreen, count } = await openDemo(page);
    await photo(1).tap();
    await expect(count).toHaveText("013");
    await expect(onScreen).toHaveCSS("animation-name", "slide-arrive");
    await expect(onScreen).toHaveCSS("transform", "none");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the screen shows a photo from the phone, and nothing looks tappable", async ({ page }) => {
    await page.goto("/");
    const { section, count } = demo(page);
    await expect(section.locator(".slides img")).toHaveCount(1);
    await expect(section.locator(".slide-credit")).toHaveText("Priya");
    await expect(count).toHaveText("012");
    await expect(section.locator(".sender")).toHaveAttribute("inert");
    await expect(section.locator(".sender-title")).toBeHidden();
  });
});
