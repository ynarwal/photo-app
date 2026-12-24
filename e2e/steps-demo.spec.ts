import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

function demo(page: Page) {
  const section = page.locator("section.how");
  return {
    section,
    button: (name: string) => section.getByRole("button", { name, exact: true }),
    everyone: section.locator(".wall img:visible"),
    count: section.locator(".wall-number"),
    news: section.getByRole("status"),
  };
}

async function openDemo(page: Page, path = "/") {
  await page.goto(path);
  const parts = demo(page);
  await parts.section.locator(".steps-phone").first().scrollIntoViewIfNeeded();
  await expect(parts.section.locator(".steps-phone").first()).not.toHaveAttribute("inert");
  return parts;
}

test("a visitor opens the event, gives a name and sends a photo that joins everyone's", async ({ page }) => {
  const { section, button, everyone, count, news } = await openDemo(page);
  await expect(count).toHaveText("009");
  await expect(everyone).toHaveCount(9);
  await button("Open the event").tap();
  await expect(section.getByText("What’s your name?")).toBeVisible();
  await button("Continue").tap();
  await button("Add photos").tap();
  const sent = await button("Send photo 1").locator("img").getAttribute("src");
  await button("Send photo 1").tap();
  await expect(section.getByText("It’s in")).toBeVisible();
  await expect(news).toHaveText("Your photo is in. The event has 10 photos.");
  await expect(count).toHaveText("010");
  await expect(everyone).toHaveCount(10);
  await expect(everyone.first()).toHaveAttribute("src", sent!);
  await button("Add another").tap();
  await expect(button("Send photo 1")).toBeDisabled();
  await expect(button("Send photo 2")).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the keyboard walks through every step", async ({ page }) => {
  const { button, news } = await openDemo(page);
  await button("Open the event").focus();
  for (const next of ["Continue", "Add photos", "Send photo 1", "Add another"]) {
    await page.keyboard.press("Enter");
    await expect(button(next)).toBeFocused();
  }
  await expect(news).toHaveText("Your photo is in. The event has 10 photos.");
});

test("every photo can be sent once, and then nothing more is offered", async ({ page }) => {
  const { button, everyone } = await openDemo(page, "/?for=trip");
  await expect(everyone).toHaveCount(4);
  await button("Open the event").tap();
  await button("Continue").tap();
  await button("Add photos").tap();
  for (let i = 1; i <= 4; i++) {
    await button(`Send photo ${i}`).tap();
    if (i < 4) await button("Add another").tap();
  }
  await expect(button("Add another")).toBeHidden();
  await expect(everyone).toHaveCount(8);
});

test("changing the kind of event starts the steps again with its photos", async ({ page }) => {
  const { section, button, everyone, count } = await openDemo(page);
  await button("Open the event").tap();
  await button("Continue").tap();
  await button("Add photos").tap();
  await button("Send photo 1").tap();
  await expect(count).toHaveText("010");
  await page.getByRole("radio", { name: "Trip" }).check();
  await expect(button("Open the event")).toBeVisible();
  await expect(count).toHaveText("004");
  await expect(everyone).toHaveCount(4);
  for (const photo of await section.locator("img[data-photo]").all()) await expect(photo).toHaveAttribute("src", /^\/e\/demo\/trip\/photos\//);
});

test("sending a photo saves nothing and posts nothing", async ({ page }) => {
  const { button, count } = await openDemo(page);
  const methods: string[] = [];
  page.on("request", (request) => methods.push(request.method()));
  await button("Open the event").tap();
  await button("Continue").tap();
  await button("Add photos").tap();
  await button("Send photo 1").tap();
  await expect(count).toHaveText("010");
  expect(methods.filter((method) => method !== "GET")).toEqual([]);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  for (const width of [360, 1280]) {
    test(`the camera's corners frame the QR code and leave the sign's words alone on a ${width}px screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const { section } = await openDemo(page);
      const framing = async () => {
        await page.evaluate(() => document.fonts.ready);
        const [corners, code, name, words] = await Promise.all([".corners", ".seen .sign-code :is(svg, img)", ".seen .sign b", ".seen .sign p"].map((part) => section.locator(part).boundingBox()));
        return {
          left: Math.round(code!.x - corners!.x),
          right: Math.round(corners!.x + corners!.width - code!.x - code!.width),
          top: Math.round(code!.y - corners!.y),
          bottom: Math.round(corners!.y + corners!.height - code!.y - code!.height),
          underName: corners!.y - name!.y - name!.height,
          overWords: words!.y - corners!.y - corners!.height,
        };
      };
      const expectFramed = async () => {
        const { underName, overWords, ...edges } = await framing();
        expect(edges).toEqual({ left: 8, right: 8, top: 8, bottom: 8 });
        expect(underName).toBeGreaterThanOrEqual(4);
        expect(overWords).toBeGreaterThanOrEqual(4);
      };
      await expectFramed();
      await page.getByRole("radio", { name: "Trip" }).check();
      await expect(section.locator(".seen .sign-code img")).toBeVisible();
      await expectFramed();
    });
  }

  test("the photo joins everyone's without flying", async ({ page }) => {
    const { section, button, count } = await openDemo(page);
    await expect(section.locator(".corners")).toHaveCSS("animation-name", "none");
    await button("Open the event").tap();
    await button("Continue").tap();
    await button("Add photos").tap();
    await button("Send photo 1").tap();
    await expect(count).toHaveText("010");
    await expect(page.locator(".landing-flyer")).toHaveCount(0);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the phone looks at the code, and nothing can be tapped", async ({ page }) => {
    await page.goto("/");
    const { section, everyone } = demo(page);
    await expect(section.getByText("Open the event")).toBeVisible();
    await expect(section.locator(".steps-phone").first()).toHaveAttribute("inert");
    await expect(everyone).toHaveCount(9);
  });
});
