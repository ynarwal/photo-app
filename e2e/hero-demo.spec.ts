import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const START_COUNT = "011";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

function phones(page: Page) {
  const front = page.locator(".device.phone");
  const back = page.locator(".device.back");
  return { front, back, add: front.getByRole("button", { name: "Add photos" }), picker: front.getByRole("dialog", { name: "Pick a photo" }) };
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a tap sends a sample photo to both phones, and the first phone steps aside to show it", async ({ page }) => {
    await page.goto("/");
    const { front, back, add, picker } = phones(page);
    await add.tap();
    await expect(picker).toBeVisible();
    const choice = picker.getByRole("button", { name: "Photo 2 of 3" });
    const src = await choice.getAttribute("data-src");
    await choice.tap();
    await expect(front.locator("#grid img").first()).toHaveAttribute("src", src!);
    await expect(front.locator("#counter")).toHaveText("012");
    await expect(page.locator(".pair")).toHaveAttribute("data-showing", "back");
    await expect(back.locator(".photos img").first()).toHaveAttribute("src", src!);
    await expect(back.locator(".counter")).toHaveText("012");
    await expect(page.locator("#hero-news")).toHaveText("The photo is on both phones. The event has 12 photos.");
    await expect(page.locator(".pair")).not.toHaveAttribute("data-showing");
    await expect(add).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("one photo arrives by itself when nobody touches the page, and only once", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    const { front, back } = phones(page);
    await page.clock.runFor(1000);
    await expect(front.locator("#counter")).toHaveText(START_COUNT);
    await page.clock.runFor(5000);
    await expect(front.locator("#counter")).toHaveText("012");
    await expect(back.locator(".counter")).toHaveText("012");
    await page.clock.runFor(60_000);
    await expect(front.locator("#counter")).toHaveText("012");
  });

  test("no photo arrives by itself once the visitor has done anything", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await page.clock.runFor(1000);
    await page.keyboard.press("Tab");
    await page.clock.runFor(60_000);
    await expect(phones(page).front.locator("#counter")).toHaveText(START_COUNT);
  });
});

test("the keyboard opens the picker, Escape closes it, and Enter sends a photo", async ({ page }) => {
  await page.goto("/");
  const { front, back, add, picker } = phones(page);
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(picker.getByRole("button", { name: "Photo 1 of 3" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(front.locator("#counter")).toHaveText("012");
  await expect(back.locator(".counter")).toHaveText("012");
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(front).toHaveCSS("opacity", "1");
  await expect(page.locator(".pair")).not.toHaveAttribute("data-showing");
  await expect(picker).toBeInViewport();
  await expect(picker.getByRole("button", { name: "Photo 1 of 3" })).toBeDisabled();
  await expect(picker.getByRole("button", { name: "Photo 2 of 3" })).toBeFocused();
});

test("a visitor's own photo shows on both phones and never leaves the device", async ({ page }) => {
  await page.goto("/");
  const { front, back, add, picker } = phones(page);
  await add.tap();
  await expect(picker.getByText("It stays on your device.")).toBeVisible();
  const requests: string[] = [];
  page.on("request", (request) => { if (!request.url().startsWith("blob:")) requests.push(request.url()); });
  const chooser = page.waitForEvent("filechooser");
  await picker.getByRole("button", { name: "Use your own photo" }).tap();
  await (await chooser).setFiles({ name: "mine.png", mimeType: "image/png", buffer: PNG });
  await expect(front.locator("#grid img").first()).toHaveAttribute("src", /^blob:/);
  await expect(back.locator(".photos img").first()).toHaveAttribute("src", /^blob:/);
  await expect(front.locator("#counter")).toHaveText("012");
  await expect(page.locator("#hero-news")).toContainText("Yours stays on your device.");
  expect(requests).toEqual([]);
});

test("a file the browser can't show is refused with a plain message", async ({ page }) => {
  await page.goto("/");
  const { front, add, picker } = phones(page);
  await add.tap();
  const chooser = page.waitForEvent("filechooser");
  await picker.getByRole("button", { name: "Use your own photo" }).tap();
  await (await chooser).setFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a photo") });
  await expect(picker.getByText("This browser can’t show that photo. Try another one.")).toBeVisible();
  await expect(front.locator("#counter")).toHaveText(START_COUNT);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the photo still reaches both phones, nothing slides, and nothing arrives by itself", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    const { front, back, add, picker } = phones(page);
    await page.clock.runFor(60_000);
    await expect(front.locator("#counter")).toHaveText(START_COUNT);
    await add.tap();
    await picker.getByRole("button", { name: "Photo 1 of 3" }).tap();
    await page.clock.runFor(2000);
    await expect(front).toHaveCSS("transform", "none");
    await expect(back.locator(".counter")).toHaveText("012");
    await page.clock.runFor(2000);
    await expect(front).toHaveCSS("opacity", "1");
    await expect(front.locator("#counter")).toHaveText("012");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("both phones show the same finished event", async ({ page }) => {
    await page.goto("/");
    const { front, back, picker } = phones(page);
    await expect(front.locator("#counter")).toHaveText(START_COUNT);
    await expect(back.locator(".counter")).toHaveText(START_COUNT);
    await expect(front.locator("#grid figure")).toHaveCount(11);
    await expect(back.locator(".photos figure")).toHaveCount(11);
    await expect(picker).toBeHidden();
    await expect(page.getByRole("link", { name: "Create an event" })).toBeVisible();
  });
});
