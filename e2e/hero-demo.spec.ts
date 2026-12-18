import { expect, test, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const START_COUNT = "012";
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
    await expect(front.locator("#counter")).toHaveText("013");
    await expect(page.locator(".pair")).toHaveAttribute("data-showing", "back");
    await expect(back.locator(".photos img").first()).toHaveAttribute("src", src!);
    await expect(back.locator(".counter")).toHaveText("013");
    await expect(page.locator("#hero-news")).toHaveText("The photo is on both phones. The event has 13 photos.");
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
    await expect(front.locator("#counter")).toHaveText("013");
    await expect(back.locator(".counter")).toHaveText("013");
    await page.clock.runFor(60_000);
    await expect(front.locator("#counter")).toHaveText("013");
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
  await expect(front.locator("#counter")).toHaveText("013");
  await expect(back.locator(".counter")).toHaveText("013");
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
  await expect(front.locator("#counter")).toHaveText("013");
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
    await expect(back.locator(".counter")).toHaveText("013");
    await page.clock.runFor(2000);
    await expect(front).toHaveCSS("opacity", "1");
    await expect(front.locator("#counter")).toHaveText("013");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("both phones show the same finished event", async ({ page }) => {
    await page.goto("/");
    const { front, back, picker } = phones(page);
    await expect(front.locator("#counter")).toHaveText(START_COUNT);
    await expect(back.locator(".counter")).toHaveText(START_COUNT);
    await expect(front.locator("#grid figure")).toHaveCount(12);
    await expect(back.locator(".photos figure")).toHaveCount(12);
    await expect(picker).toBeHidden();
    await expect(page.getByRole("link", { name: "Create an event" })).toBeVisible();
  });
});

const KINDS = [
  { kind: "birthday", label: "Birthday", name: "Sam turns 30", note: "Thirty, somehow. Add your photos, flattering or not.", owner: "Noor’s phone", challenge: "Sam mid-laugh", band: "rgb(109, 47, 122)" },
  { kind: "trip", label: "Trip", name: "Lisbon trip", note: "Four days, five of us, one very long lunch. Put them all here.", owner: "Marta’s phone", challenge: "The best breakfast", band: "rgb(180, 83, 42)" },
  { kind: "work", label: "Work do", name: "Third floor away day", note: "No slides today. Add your photos, and be kind about the raft.", owner: "Helen’s phone", challenge: "Your raft, still floating", band: "rgb(31, 107, 74)" },
];

async function expectKind(page: Page, { kind, label, name, note, owner, challenge, band }: (typeof KINDS)[number]) {
  const { front, back } = phones(page);
  await expect(front.locator("#top h1")).toHaveText(name);
  await expect(back.locator(".top b")).toHaveText(name);
  for (const phone of [front, back]) {
    await expect(phone.locator(".hello")).toHaveText(note);
    await expect(phone.locator(".challenges b").first()).toHaveText(challenge);
    await expect(phone.locator(".counter")).toHaveText("005");
    await expect(phone.locator(".photos img").first()).toHaveAttribute("src", new RegExp(`^/e/demo/${kind}/photos/`));
    await expect(phone.locator(".top")).toHaveCSS("border-top-color", band);
  }
  await expect(page.locator("p.owner").first()).toHaveText(owner);
  await expect(page.getByRole("link", { name: "Try a sample event" })).toHaveAttribute("href", `/demo?kind=${kind}`);
  if (await page.getByRole("radiogroup", { name: "Kind of event" }).isVisible()) await expect(page.getByRole("radio", { name: label })).toBeChecked();
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`choosing a kind of event, with motion set to ${reducedMotion}`, () => {
    test.use({ reducedMotion });

    test("a tap changes both phones, the address and the sample link", async ({ page }) => {
      await page.goto("/");
      for (const choice of KINDS) {
        await page.getByRole("radio", { name: choice.label }).tap();
        await expectKind(page, choice);
        await expect(page).toHaveURL(new RegExp(`\\?for=${choice.kind}$`));
      }
      await page.getByRole("radio", { name: "Wedding" }).tap();
      await expect(phones(page).front.locator("#top h1")).toHaveText("Maya & Theo’s wedding");
      await expect(page).toHaveURL(/\/$/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    test("the arrow keys move between the kinds, and a photo sent then is one of that kind's", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("radio", { name: "Wedding" }).focus();
      for (const choice of KINDS) {
        await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("radio", { name: choice.label })).toBeFocused();
        await expectKind(page, choice);
        await expect(page.locator("#hero-news")).toHaveText(`Both phones now show ${choice.name}.`);
      }
      const { front, back, add } = phones(page);
      await add.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect(front.locator("#grid img").first()).toHaveAttribute("src", /^\/e\/demo\/work\/photos\//);
      await expect(back.locator(".counter")).toHaveText("006");
    });
  });
}

test("the photos of the other kinds load when the visitor reaches for the switcher, not before", async ({ page }) => {
  const others: string[] = [];
  page.on("request", (request) => { if (/\/e\/demo\/(birthday|trip|work)\//.test(request.url())) others.push(request.url()); });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(others).toEqual([]);
  await page.getByRole("radio", { name: "Wedding" }).focus();
  await expect.poll(() => others.length).toBe(24);
});

test("a link opens on its kind, and the kind is kept after a reload", async ({ page }) => {
  await page.goto("/?for=trip");
  await expectKind(page, KINDS[1]!);
  await page.getByRole("radio", { name: "Work do" }).tap();
  await expectKind(page, KINDS[2]!);
  await page.reload();
  await expectKind(page, KINDS[2]!);
  await page.goto("/?for=funeral");
  await expect(phones(page).front.locator("#top h1")).toHaveText("Maya & Theo’s wedding");
});

test.describe("a link to a kind without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows that kind on both phones and hides the switcher", async ({ page }) => {
    await page.goto("/?for=work");
    await expectKind(page, KINDS[2]!);
    await expect(page.locator(".hero-tabs")).toBeHidden();
  });
});
