import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

test("the landing page's present opens once it is in view, and a tap wraps and opens it", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section.gifting");
  const letter = section.locator(".letter");
  await expect(section.getByRole("button", { name: "Open the present" })).toHaveCount(1);
  await section.locator(".present").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(section.getByRole("button", { name: "Wrap the present again" })).toBeVisible();
  await expect(letter).toHaveCSS("opacity", "1");
  await expect(letter).toContainText("Mum and Dad gave you a photo event for up to 100 guests");
  await section.getByRole("button", { name: "Wrap the present again" }).click();
  await expect(letter).toHaveCSS("opacity", "0");
  await section.getByRole("button", { name: "Open the present" }).press("Enter");
  await expect(letter).toHaveCSS("opacity", "1");
  await section.getByRole("button", { name: "Wrap the present again" }).click();
  await expect(letter).toHaveCSS("opacity", "0");
  await section.getByRole("link", { name: "Gift an event" }).click();
  await expect(page).toHaveURL(/\/gift$/);
});

test("changing the kind of event changes who the present is from", async ({ page }) => {
  await page.goto("/races");
  await expect(page.locator(".gifting .letter")).toContainText("The running club gave you a photo event");
  await page.getByRole("radio", { name: "Birthday" }).check();
  await expect(page.locator(".gifting .letter")).toContainText("Aunt Jo gave you a photo event");
  await expect(page.locator(".gifting .shots img").first()).toHaveAttribute("src", /\/birthday\//);
});

test("a new pack is all ready to use, a tap uses an event, another puts it back, and the count follows", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section.several");
  const cards = section.locator(".event-card:visible");
  const left = section.getByRole("status");
  await section.locator(".pack-fan").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(cards).toHaveCount(5);
  await expect(left).toHaveText("5 events, ready to use");
  const launch = section.getByRole("button", { name: /Launch/ });
  await expect(launch).toBeEnabled();
  await launch.click({ position: { x: 15, y: 60 } });
  await expect(launch).toHaveAttribute("aria-pressed", "true");
  await expect(launch).toContainText("Used");
  await expect(left).toHaveText("4 of 5 left to use");
  await launch.press("Enter");
  await expect(launch).toHaveAttribute("aria-pressed", "false");
  await expect(left).toHaveText("5 events, ready to use");
  const lefts = await cards.evaluateAll((all) => all.map((card) => card.getBoundingClientRect().left));
  for (const [i, start] of lefts.slice(1).entries()) expect(start - lefts[i]!, `card ${i + 1} shows enough to tap`).toBeGreaterThanOrEqual(44);
  await section.getByRole("link", { name: "For organisers" }).click();
  await expect(page).toHaveURL(/\/organisers$/);
});

test("both offers fit a 320px phone and a computer", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    for (const name of ["gifting", "several"]) {
      await page.locator(`section.${name}`).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
    }
  }
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the present is open and the pack is dealt", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".gifting .letter")).toHaveCSS("opacity", "1");
    await expect(page.locator(".gifting .wrapping")).toBeHidden();
    await expect(page.locator(".event-card:visible")).toHaveCount(5);
  });
});
