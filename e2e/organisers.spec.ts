import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

test("the pack picker changes the fan, and the choice is kept when a visitor goes to sign in", async ({ page }) => {
  await page.goto("/organisers");
  await expect(page.getByRole("heading", { name: /You run the event/, level: 1 })).toBeVisible();
  const packs = page.locator("section.packs");
  const left = packs.locator(".left-count");
  await packs.getByRole("button", { name: "10% off from 3" }).click();
  await expect(left).toHaveText("3 events, ready to use");
  await expect(packs.locator(".event-card:visible")).toHaveCount(3);
  await expect(packs.getByText("$47.22", { exact: true })).toBeVisible();
  await packs.getByRole("button", { name: "30% off from 20" }).click();
  await expect(left).toHaveText("20 events, ready to use");
  await packs.getByRole("radio", { name: "Up to 250 guests" }).check();
  await packs.getByRole("button", { name: "Buy 20 events" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/host/packs?events=20&tier=guests_250");
  await expect(page.getByText("keep what you picked")).toBeVisible();
});

test("trying a look changes the company's name, address, colour and button", async ({ page }) => {
  await page.goto("/organisers");
  const company = page.locator("section.company");
  const phone = company.locator(".company-phone");
  const header = phone.locator(".top");
  await expect(phone).toContainText("photos.harbourhall.example", { useInnerText: true });
  await expect(phone).not.toContainText("Field Day", { useInnerText: true });
  const before = await header.evaluate((el) => getComputedStyle(el).backgroundColor);
  await company.getByRole("radio", { name: "Field Day" }).check();
  await expect(phone).toContainText("photos.fieldday.example", { useInnerText: true });
  await expect(phone).toContainText("Field Day", { useInnerText: true });
  await expect(phone).not.toContainText("Harbour Hall", { useInnerText: true });
  await expect(header).not.toHaveCSS("background-color", before);
  await expect(phone.locator(".add")).toHaveCSS("border-radius", "22px");
  await expect(company.getByRole("link", { name: "Email us about white label" })).toHaveAttribute("href", /^mailto:[^?]+\?subject=/);
});

test("the page fits every screen width", async ({ page }) => {
  for (const [width, height] of [[320, 640], [360, 740], [740, 360], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/organisers");
    for (const name of ["packs", "company", "days"]) {
      await page.locator(`section.${name}`).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
    }
  }
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("a pack can be picked and a look tried", async ({ page }) => {
    await page.goto("/organisers");
    await page.getByRole("radio", { name: "Northside Events" }).check();
    await expect(page.locator(".company-phone")).toContainText("photos.northside.example", { useInnerText: true });
    await page.getByRole("radio", { name: "10 events, 25% off" }).check();
    await page.getByRole("button", { name: "Buy 10 events" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/host/packs?events=10&tier=guests_100");
  });
});
