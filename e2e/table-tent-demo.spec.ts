import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const NAME = "Anna & Bo’s <b>40th</b>";

async function signIn(page: Page): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tent-${token.slice(0, 8)}@example.com', ${Date.now() + 3_600_000})`);
  await page.context().addCookies([{ name: "session", value: token, url: BASE_URL }]);
}

function demo(page: Page) {
  const section = page.locator("section.print");
  return {
    section,
    field: section.getByLabel("Your event’s name"),
    name: section.locator(".tent h3"),
    create: section.getByRole("link", { name: "Create this event" }),
    news: section.getByRole("status"),
  };
}

async function openDemo(page: Page) {
  await page.goto("/");
  const parts = demo(page);
  await parts.section.scrollIntoViewIfNeeded();
  await expect(parts.field).toBeVisible();
  return parts;
}

test("the tent shows the name as it is typed, as plain text, and shrinks a long one", async ({ page }) => {
  const { field, name, news } = await openDemo(page);
  await expect(name).toHaveText("Maya & Theo’s wedding");
  await field.tap();
  await field.pressSequentially(NAME);
  await expect(name).toHaveText(NAME);
  await expect(name.locator("b")).toHaveCount(0);
  await expect(news).toHaveText(`The table tent says “${NAME}”.`);
  const usual = await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await field.fill("The Very Long Name Of A Golden Wedding Anniversary Weekend By The Sea");
  expect(await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(usual);
  await expect(field).toHaveAttribute("maxlength", "200");
  await field.fill("W".repeat(200));
  const tent = (await page.locator(".tent").boundingBox())!;
  expect(tent.x + tent.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await field.fill("");
  await expect(name).toHaveText("Maya & Theo’s wedding");
});

test("the name is waiting in the new event form after sign-in, and no request carries it before that", async ({ page }) => {
  const { field, create } = await openDemo(page);
  const sent: string[] = [];
  page.on("request", (request) => sent.push(decodeURIComponent(request.url()) + (request.postData() ?? "")));
  await field.focus();
  await page.keyboard.type(NAME);
  await page.keyboard.press("Enter");
  await expect(create).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Create your event" })).toBeVisible();
  await signIn(page);
  await page.goto("/host");
  const sheet = page.getByRole("dialog", { name: "New event" });
  await expect(sheet.getByLabel("Event name")).toHaveValue(NAME);
  await expect(sheet.getByLabel("Event name")).toBeFocused();
  expect(sent.filter((request) => request.includes("Anna"))).toEqual([]);
  await page.reload();
  await expect(sheet).toBeHidden();
  await page.getByRole("link", { name: "Create an event" }).click();
  await expect(page.getByLabel("Event name")).toHaveValue(NAME);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  await page.goto("/host/new");
  await expect(page.getByLabel("Event name")).toHaveValue("");
});

test("a signed-in host goes straight to the form with the name filled in", async ({ page }) => {
  await signIn(page);
  const { field, create } = await openDemo(page);
  await field.fill(NAME);
  await create.tap();
  await expect(page).toHaveURL(`${BASE_URL}/host/new`);
  await expect(page.getByLabel("Event name")).toHaveValue(NAME);
});

test("nothing is carried when nothing was typed", async ({ page }) => {
  await signIn(page);
  const { create } = await openDemo(page);
  await create.tap();
  await expect(page.getByLabel("Event name")).toHaveValue("");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the tent is finished, there is no dead field, and the button still leads to sign-in", async ({ page }) => {
    await page.goto("/");
    const { section, field, name, create } = demo(page);
    await expect(name).toHaveText("Maya & Theo’s wedding");
    await expect(section.locator(".tent-qr svg")).toBeVisible();
    await expect(field).toBeHidden();
    await create.click();
    await expect(page).toHaveURL(/\/login\?next=\/host\/new$/);
  });
});
