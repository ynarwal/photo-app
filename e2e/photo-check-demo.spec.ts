import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

function demo(page: Page) {
  const section = page.locator("section.photo-check");
  return {
    section,
    sendPhoto: section.getByRole("button", { name: "Send a photo from the party" }),
    sendStatue: section.getByRole("button", { name: "Send a photo of a marble statue" }),
    approve: section.getByRole("button", { name: "Approve" }),
    remove: section.getByRole("button", { name: "Delete" }),
    statueOnScreen: section.locator(".check-slide .statue"),
    photoOnScreen: section.locator(".check-slide img"),
    news: section.getByRole("status"),
  };
}

async function openDemo(page: Page, path = "/") {
  await page.goto(path);
  const parts = demo(page);
  await parts.section.scrollIntoViewIfNeeded();
  await expect(parts.section.locator(".check-send")).not.toHaveAttribute("inert");
  return parts;
}

test("the statue waits for the host, and approving it puts it on the big screen", async ({ page }) => {
  const { section, approve, sendPhoto, sendStatue, statueOnScreen, photoOnScreen, news } = await openDemo(page);
  await expect(section.getByText("Nothing to review")).toBeVisible();
  await expect(approve).toBeHidden();
  await sendStatue.tap();
  await expect(section.getByText("May show nudity", { exact: true })).toBeVisible();
  await expect(statueOnScreen).toHaveCSS("opacity", "0");
  await approve.tap();
  await expect(statueOnScreen).toHaveCSS("opacity", "1");
  await expect(photoOnScreen).toHaveCSS("opacity", "0");
  await expect(news).toHaveText("Approved. The statue is on the big screen.");
  await expect(approve).toBeHidden();
  await sendPhoto.tap();
  await expect(photoOnScreen).toHaveCSS("opacity", "1");
  await expect(statueOnScreen).toHaveCSS("opacity", "0");
  await sendStatue.tap();
  await expect(approve).toBeVisible();
  await expect(statueOnScreen).toHaveCSS("opacity", "0");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the keyboard deletes the statue, and the focus moves to what happened", async ({ page }) => {
  const { section, approve, remove, sendStatue, statueOnScreen, news } = await openDemo(page);
  await sendStatue.focus();
  await page.keyboard.press("Enter");
  await expect(approve).toBeVisible();
  await approve.focus();
  await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(news).toHaveText("Deleted. The room won’t see the statue.");
  await expect(section.locator(".check-done")).toBeFocused();
  await expect(section.getByText("Deleted. The room won’t see it.")).toBeVisible();
  await expect(statueOnScreen).toHaveCSS("opacity", "0");
});

test("a tap while a photo is on its way finishes the first step instead of losing it", async ({ page }) => {
  const { approve, sendPhoto, sendStatue, photoOnScreen, statueOnScreen } = await openDemo(page);
  await sendStatue.tap();
  await sendPhoto.tap();
  await expect(approve).toBeVisible();
  await expect(photoOnScreen).toHaveCSS("opacity", "1");
  await approve.tap();
  await sendPhoto.tap();
  await expect(approve).toBeHidden();
  await expect(photoOnScreen).toHaveCSS("opacity", "1");
  await expect(statueOnScreen).toHaveCSS("opacity", "0");
});

test("every button is big enough to tap on the narrowest phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { sendPhoto, sendStatue, approve, remove } = await openDemo(page);
  await sendStatue.tap();
  await expect(approve).toBeVisible();
  for (const button of [sendPhoto, sendStatue, approve, remove]) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the demo sends nothing, and follows the kind of event in the address", async ({ page }) => {
  const { section, approve, sendStatue, photoOnScreen, news } = await openDemo(page, "/?for=trip");
  await expect(photoOnScreen).toHaveAttribute("src", /^\/e\/demo\/trip\/photos\/[0-9a-f-]+\/display$/);
  await expect(section.locator(".check-guest figcaption b")).toHaveText("Martha’s phone");
  const methods: string[] = [];
  page.on("request", (request) => methods.push(request.method()));
  await sendStatue.tap();
  await expect(approve).toBeVisible();
  await approve.tap();
  await sendStatue.tap();
  await expect(news).toContainText("waits for you");
  expect(methods.filter((method) => method !== "GET")).toEqual([]);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the statue is already waiting, and nothing can be tapped", async ({ page }) => {
    await page.goto("/");
    const { section, statueOnScreen } = demo(page);
    await expect(section.getByText("May show nudity", { exact: true })).toBeVisible();
    const explanation = section.locator("noscript span");
    await expect(explanation).toBeVisible();
    await expect(explanation).toHaveText("One waits for you");
    await expect(section.getByText("Tap one to send it")).toBeHidden();
    await expect(statueOnScreen).toHaveCSS("opacity", "0");
    await expect(section.locator(".check-phone[inert]")).toHaveCount(2);
  });
});
