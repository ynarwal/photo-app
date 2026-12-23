import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

function access(page: Page) {
  const section = page.locator("section.access");
  return { section, guest: section.locator(".door.guest"), stranger: section.locator(".door.stranger"), news: section.getByRole("status") };
}

async function openSection(page: Page): Promise<void> {
  const isLoaded = page.waitForResponse(/\/assets\/access-demo\.[0-9a-f]+\.js$/);
  await page.goto("/");
  await access(page).section.scrollIntoViewIfNeeded();
  await isLoaded;
}

test("tapping each way in shows what the guest and the stranger see", async ({ page }) => {
  await openSection(page);
  const { section, guest, stranger, news } = access(page);
  await expect(section.getByRole("radio", { name: "Link only" })).toBeChecked();
  await expect(stranger).toContainText("Link not working");
  await expect(stranger.getByText("This event is password protected.")).toBeHidden();
  await section.locator("label", { hasText: "Password" }).tap();
  await expect(stranger.getByText("This event is password protected.")).toBeVisible();
  await expect(stranger.getByText("Link not working")).toBeHidden();
  await expect(guest.locator(".gate:visible")).toHaveCSS("opacity", "0");
  await expect(guest.locator(".photos img").first()).toBeVisible();
  await expect(news).toContainText("is asked for the password");
  await section.locator("label", { hasText: "Invite-only" }).tap();
  await expect(stranger.getByText("This event is invite-only.")).toBeVisible();
  await expect(guest.getByText("has their own link")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the arrow keys move between the ways in", async ({ page }) => {
  await openSection(page);
  const { section, stranger, news } = access(page);
  await section.getByRole("radio", { name: "Link only" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(section.getByRole("radio", { name: "Password" })).toBeChecked();
  await expect(stranger.getByText("This event is password protected.")).toBeVisible();
  await expect(news).toContainText("The guest gets in with the link and the password.");
  await page.keyboard.press("ArrowLeft");
  await expect(stranger.getByText("Link not working")).toBeVisible();
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the door plays again for each way in, and the labels follow it", async ({ page }) => {
    await openSection(page);
    const { section } = access(page);
    const door = section.locator(".door-view");
    await door.scrollIntoViewIfNeeded();
    await expect(door.getByText("Has the link", { exact: true })).toBeVisible();
    const moving = () => door.locator(".door-guest").evaluate((guest) => guest.getAnimations().length);
    await expect.poll(moving).toBe(1);
    await expect.poll(moving).toBe(0);
    await section.locator("label", { hasText: "Password" }).tap();
    await expect.poll(moving).toBe(1);
    await expect(door.getByText("Knows the password")).toBeVisible();
    await expect(door.getByText("Has the link", { exact: true })).toBeHidden();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the screens change at once", async ({ page }) => {
    await openSection(page);
    const { section, guest, stranger } = access(page);
    await section.locator("label", { hasText: "Password" }).tap();
    await expect(stranger.locator(".gate:visible")).toHaveCSS("animation-name", "none");
    await expect(guest.locator(".gate:visible")).toHaveCSS("animation-name", "none");
    await expect(guest.locator(".gate:visible")).toHaveCSS("opacity", "0");
    expect(await section.locator(".door-guest").evaluate((el) => el.getAnimations().length)).toBe(0);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the demo still switches", async ({ page }) => {
    await page.goto("/");
    const { section, stranger } = access(page);
    await expect(stranger.getByText("Link not working")).toBeVisible();
    await section.locator("label", { hasText: "Invite-only" }).tap();
    await expect(stranger.getByText("This event is invite-only.")).toBeVisible();
    await expect(stranger.getByText("Link not working")).toBeHidden();
  });
});
