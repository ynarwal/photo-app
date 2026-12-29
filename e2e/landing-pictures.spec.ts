import { expect, test, type Locator, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

async function openSection(page: Page, name: "guestbook" | "originals"): Promise<Locator> {
  await page.goto("/");
  const section = page.locator(`section.${name}`);
  await section.locator(".tray").scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute("data-script-ready");
  return section;
}

async function drag(page: Page, card: Locator, by: { x: number; y: number }): Promise<void> {
  const box = (await card.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height - 14];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by.x, y + by.y, { steps: 6 });
  await page.mouse.up();
}

test("a note can be dragged about, but not off the table", async ({ page }) => {
  const section = await openSection(page, "guestbook");
  const note = section.locator(".note-1");
  await expect(note).toHaveCSS("cursor", "grab");
  const before = (await note.boundingBox())!;
  await drag(page, note, { x: 30, y: -40 });
  const after = (await note.boundingBox())!;
  expect(after.x - before.x).toBeCloseTo(30, 0);
  expect(after.y - before.y).toBeCloseTo(-40, 0);
  await drag(page, note, { x: -900, y: -900 });
  const desk = (await section.locator(".desk").boundingBox())!;
  const atEdge = (await note.boundingBox())!;
  expect(atEdge.x).toBeGreaterThanOrEqual(desk.x - 1);
  expect(atEdge.y).toBeGreaterThanOrEqual(desk.y - 1);
});

test("a visitor's own note stays in the page, and only one is kept", async ({ page }) => {
  const section = await openSection(page, "guestbook");
  const methods: string[] = [];
  page.on("request", (request) => methods.push(request.method()));
  const field = section.getByLabel("Write one yourself");
  await section.getByRole("button", { name: "Add it" }).tap();
  await expect(field).toBeFocused();
  await expect(section.locator(".yours")).toHaveCount(0);
  await field.fill("Best night <b>ever</b>");
  await section.getByRole("button", { name: "Add it" }).tap();
  await expect(section.locator(".yours p")).toHaveText("Best night <b>ever</b>");
  await expect(section.locator(".yours footer")).toHaveText("You");
  await expect(section.getByRole("status")).toHaveText("Your note is in the guestbook.");
  await field.fill("Same again next year?");
  await field.press("Enter");
  await expect(section.locator(".yours p")).toHaveText(["Same again next year?"]);
  expect(methods.filter((method) => method !== "GET")).toEqual([]);
  expect(page.url()).not.toContain("?");
  await page.reload();
  await expect(page.locator(".yours")).toHaveCount(0);
});

test("the voice message moves along its wave", async ({ page }) => {
  const section = await openSection(page, "guestbook");
  const seek = section.getByRole("slider", { name: "Move along the voice message" });
  await seek.focus();
  await page.keyboard.press("ArrowRight");
  await expect(section.locator(".voice-time")).toHaveText("0:10");
  await expect(seek).toHaveAttribute("aria-valuetext", "10 of 24 seconds");
  await page.keyboard.press("End");
  await expect(section.locator(".voice-time")).toHaveText("0:24");
});

test("the glass opens on the detail, follows a finger and moves with the arrow keys", async ({ page }) => {
  const section = await openSection(page, "originals");
  const glass = section.getByRole("application", { name: /^A dog in a bow tie\..*Use the arrow keys to look closer\.$/ });
  const lens = section.locator(".lens");
  const middle = async () => {
    const box = (await lens.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await expect(lens).toBeVisible();
  await expect.poll(async () => (await section.locator(".lens img").boundingBox())!.width).toBeGreaterThan(1000);
  const frame = (await glass.boundingBox())!;
  await glass.tap({ position: { x: frame.width * 0.7, y: frame.height * 0.6 } });
  const tapped = await middle();
  expect(tapped.x).toBeCloseTo(frame.x + frame.width * 0.7, 0);
  expect(tapped.y).toBeCloseTo(frame.y + frame.height * 0.6, 0);
  await glass.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await middle()).x).toBeLessThan(tapped.x - 5);
});

test("changing the kind of event changes the notes and the photo under the glass", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Trip" }).check();
  const section = page.locator("section.originals");
  await section.locator(".tray").scrollIntoViewIfNeeded();
  await expect(section.getByRole("application", { name: /yellow tram/ })).toBeVisible();
  await expect(section.locator(".lens img")).toHaveAttribute("src", /\/e\/demo\/trip\/photos\//);
  await expect(page.locator("section.guestbook .note-0 footer")).not.toHaveText("Nana Rose");
});

test("the magnifying glass shows when the keyboard is on it", async ({ page }) => {
  const section = await openSection(page, "originals");
  const glass = section.getByRole("application");
  await expect(glass).toBeVisible();
  await page.keyboard.press("Tab");
  await glass.focus();
  const ring = await glass.evaluate((el) => {
    const { outlineStyle, outlineWidth, content } = getComputedStyle(el, "::after");
    return { outlineStyle, outlineWidth, isDrawn: content !== "none" };
  });
  expect(ring).toEqual({ outlineStyle: "solid", outlineWidth: "3px", isDrawn: true });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("a new note fades in where it lies", async ({ page }) => {
    const section = await openSection(page, "guestbook");
    await section.getByLabel("Write one yourself").fill("Hello");
    await section.getByRole("button", { name: "Add it" }).tap();
    await expect(section.locator(".yours")).toHaveCSS("animation-name", "note-fade");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the notes and the whole photo show, with no control that would do nothing", async ({ page }) => {
    await page.goto("/");
    const [guestbook, originals] = [page.locator("section.guestbook"), page.locator("section.originals")];
    await expect(guestbook.locator(".card")).toHaveCount(3);
    await expect(guestbook.locator(".pen")).toBeHidden();
    await expect(guestbook.getByRole("slider")).toBeHidden();
    await expect(originals.getByRole("img", { name: /^A dog in a bow tie/ })).toBeVisible();
    await expect(originals.locator(".lens")).toBeHidden();
  });
});
