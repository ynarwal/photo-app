import { expect, test, type Locator, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const START_COUNT = "023";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

function hero(page: Page) {
  const table = page.locator(".table");
  return {
    table,
    gap: table.getByRole("button", { name: "Add a photo to the gap" }),
    counter: page.locator("#counter"),
    says: page.locator(".table-says"),
    news: page.locator("#hero-news"),
    typed: page.getByRole("textbox", { name: "Type your own event" }),
    create: page.locator(".hero-create a"),
    loose: (place: number) => page.getByRole("button", { name: `Add photo ${place} of 3` }),
  };
}

async function centreOnTable(page: Page, item: Locator): Promise<{ x: number; y: number }> {
  const table = (await page.locator(".table").boundingBox())!;
  const box = (await item.boundingBox())!;
  return { x: box.x + box.width / 2 - table.x, y: box.y + box.height / 2 - table.y };
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a tap on a loose photo slides it into the gap", async ({ page }) => {
    await page.goto("/");
    const { table, gap, counter, says, news, loose } = hero(page);
    await expect(table.locator(".snap")).toHaveCount(23);
    const src = await loose(2).getAttribute("data-src");
    const gapAt = await centreOnTable(page, gap);
    await loose(2).tap();
    await expect(gap).toBeHidden();
    await expect(table.locator(".snap")).toHaveCount(24);
    const added = table.locator(".snap").last();
    await expect(added.locator("img")).toHaveAttribute("src", `${src}/thumb`);
    await expect.poll(async () => {
      const { x, y } = await centreOnTable(page, added);
      return Math.hypot(x - gapAt.x, y - gapAt.y);
    }, { timeout: 10_000 }).toBeLessThan(3);
    await expect(counter).toHaveText("024");
    await expect(says).toHaveText("That’s everyone.");
    await expect(news).toHaveText("The photo filled the gap. 24 photos on the table.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("a loose photo can be dragged in, and goes back when it is let go off the table", async ({ page }) => {
    await page.goto("/");
    const { table, gap, counter, loose } = hero(page);
    await loose(1).scrollIntoViewIfNeeded();
    const from = (await loose(1).boundingBox())!;
    const to = (await gap.boundingBox())!;
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 30, start.y + 10, { steps: 4 });
    await expect(table.locator(".snap.carried")).toBeVisible();
    await page.mouse.up();
    await expect(table.locator(".snap.carried")).toHaveCount(0);
    await expect(loose(1)).toBeEnabled();
    await expect(gap).toBeVisible();
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(gap).toBeHidden();
    await expect(loose(1)).toBeDisabled();
    await expect(counter).toHaveText("024");
  });

  test("the table tours the other kinds by itself, then the page follows the one it stopped on", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    const title = page.locator(".table-name");
    await expect(title).toHaveText("Maya & Theo’s wedding");
    await page.clock.runFor(4700);
    await expect(title).toHaveText("Sam turns 30");
    await expect(page.getByRole("radio", { name: "Birthday" })).toBeChecked();
    await expect(page).toHaveURL(/\/$/);
    await page.clock.runFor(4700);
    await expect(title).toHaveText("Harbour 10K");
    await page.getByRole("button", { name: "Pause" }).tap();
    await expect(page.getByRole("button", { name: "Pause" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Add a photo to the gap" })).toBeVisible();
    await expect(page.locator(".snap.open")).toHaveCount(0);
    await expect(page).toHaveURL(/\/races$/);
    await expect(page.locator(".hero-try").getByRole("link", { name: "Try the sample" })).toHaveAttribute("href", "/demo?kind=race");
    await page.clock.runFor(60_000);
    await expect(title).toHaveText("Harbour 10K");
  });

  test("photos added to spell a long name never show before they have a place", async ({ page }) => {
    await page.goto("/");
    const unplaced = await hero(page).typed.evaluate((input: HTMLInputElement) => {
      input.value = "Summer fair";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const photos = [...document.querySelectorAll<HTMLElement>(".table .snap")];
      return { photos: photos.length, unplaced: photos.slice(24).filter((photo) => photo.style.transform === "").length };
    });
    expect(unplaced.photos).toBeGreaterThan(60);
    expect(unplaced.unplaced).toBe(0);
  });

  test("the tour goes round once and stops where it began", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await page.clock.runFor(7 * 4700);
    await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
    await expect(page.getByRole("button", { name: "Pause" })).toBeHidden();
    await page.clock.runFor(60_000);
    await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
    await expect(page).toHaveURL(/\/$/);
  });

  test("nothing moves by itself once the visitor has done anything, or on a link to one kind", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await page.clock.runFor(1000);
    await page.keyboard.press("Tab");
    await page.clock.runFor(60_000);
    await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
    await page.goto("/?for=birthday");
    await expect(page.getByRole("button", { name: "Pause" })).toBeHidden();
    await page.clock.runFor(60_000);
    await expect(page.locator(".table-name")).toHaveText("Sam turns 30");
  });
});

test("the keyboard fills the gap, and focus moves on to the next photo", async ({ page }) => {
  await page.goto("/");
  const { table, gap, counter, loose } = hero(page);
  await gap.focus();
  await page.keyboard.press("Enter");
  await expect(gap).toBeHidden();
  await expect(counter).toHaveText("024");
  await expect(loose(1)).toBeDisabled();
  await expect(loose(2)).toBeFocused();
  const second = await loose(2).getAttribute("data-src");
  await page.keyboard.press("Enter");
  await expect(table.locator(".snap").last().locator("img")).toHaveAttribute("src", `${second}/thumb`);
  await expect(table.locator(".snap")).toHaveCount(24);
  await expect(counter).toHaveText("024");
  await expect(loose(1)).toBeEnabled();
  await expect(loose(2)).toBeDisabled();
});

test("a photo on the table opens large and closes again", async ({ page }) => {
  await page.goto("/");
  const { table } = hero(page);
  const print = table.locator(".snap").first();
  const small = (await print.boundingBox())!.width;
  await print.tap();
  await expect(print).toHaveClass(/open/);
  await expect(print.locator("img")).toHaveAttribute("src", /\/display$/);
  await expect.poll(async () => (await print.boundingBox())!.width).toBeGreaterThan(small * 3);
  await print.tap();
  await expect(print).not.toHaveClass(/open/);
  await expect.poll(async () => (await print.boundingBox())!.width).toBeLessThan(small * 1.2);
});

test("a tap anywhere outside the open photo closes it, and a tap on another photo opens that one", async ({ page }) => {
  await page.goto("/");
  const open = page.locator(".snap.open");
  const print = (place: number) => page.locator(".table .snap").nth(place);
  await print(0).tap();
  await expect(print(0)).toHaveClass(/open/);
  await page.locator(".hero h1").tap();
  await expect(open).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await print(6).click();
  await expect(print(6)).toHaveClass(/open/);
  await print(18).click();
  await expect(print(18)).toHaveClass(/open/);
  await expect(open).toHaveCount(1);
  await page.mouse.click(5, 400);
  await expect(open).toHaveCount(0);
});

test("a visitor's own photo fills the gap and never leaves the device", async ({ page }) => {
  await page.goto("/");
  const { table, counter, news } = hero(page);
  await expect(page.getByText("It stays on your device.")).toBeVisible();
  const requests: string[] = [];
  page.on("request", (request) => { requests.push(`${request.method()} ${request.url()}`); });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Use your own" }).tap();
  await (await chooser).setFiles({ name: "mine.png", mimeType: "image/png", buffer: PNG });
  await expect(table.locator(".snap").last().locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(counter).toHaveText("024");
  await expect(news).toContainText("Yours stays on your device.");
  const isPartOfThePage = /^GET (blob:|[^?]+\/(assets|e\/demo)\/[^?]+$)/;
  expect(requests.filter((request) => !isPartOfThePage.test(request))).toEqual([]);
});

test("a file the browser can't show is refused with a plain message", async ({ page }) => {
  await page.goto("/");
  const { counter, gap, says } = hero(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Use your own" }).tap();
  await (await chooser).setFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a photo") });
  await expect(says).toHaveText("This browser can’t show that photo. Try another one.");
  await expect(gap).toBeVisible();
  await expect(counter).toHaveText(START_COUNT);
});

test("typing an event spells it in photos and names the button, and clearing it brings the kind back", async ({ page }) => {
  await page.goto("/?for=trip");
  const { table, counter, gap, loose, news, typed, create } = hero(page);
  await typed.fill("NYE");
  await expect(table).toHaveAttribute("data-shape", "typed");
  await expect(table.locator(".snap")).toHaveCount(44);
  await expect(counter).toHaveText("044");
  await expect(page.locator(".table-name")).toHaveText("NYE");
  await expect(create).toHaveText("Create “NYE”");
  await expect(page.getByRole("radiogroup", { name: "Kind of event" }).getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(news).toHaveText("NYE: 44 photos on the table and one gap.");
  await loose(1).tap();
  await expect(gap).toBeHidden();
  await expect(counter).toHaveText("045");
  await typed.fill("");
  await expect(page.locator(".table-name")).toHaveText("Lisbon trip");
  await expect(page.getByRole("radio", { name: "Trip" })).toBeChecked();
  await expect(create).toHaveText("Create an event");
  await expect(gap).toBeVisible();
});

test("an event typed in letters the photos can't spell still names the button", async ({ page }) => {
  await page.goto("/");
  const { table, typed, create } = hero(page);
  await typed.fill("生日");
  await expect(page.locator(".table-name")).toHaveText("生日");
  await expect(create).toHaveText("Create “生日”");
  await expect(table).toHaveAttribute("data-shape", "wedding");
});

test("the typed name is kept for the new event form", async ({ page }) => {
  await page.goto("/");
  const { typed, create } = hero(page);
  await typed.fill("Summer fair");
  await page.keyboard.press("Enter");
  await expect(create).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Create your event" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("event-name-draft") ?? "{}").name)).toBe("Summer fair");
});

test("with reduced motion the photos change place even when the browser's frame began before the tap", async ({ page }) => {
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => request((now) => draw(now - 100));
  });
  await page.goto("/");
  const { table, gap } = hero(page);
  const before = await centreOnTable(page, table.locator(".snap").first());
  await page.getByRole("radio", { name: "Birthday" }).tap();
  await expect.poll(async () => {
    const { x, y } = await centreOnTable(page, table.locator(".snap").first());
    return Math.hypot(x - before.x, y - before.y);
  }).toBeGreaterThan(10);
  const gapAt = await centreOnTable(page, gap);
  expect(gapAt.x).toBeCloseTo((await table.boundingBox())!.width / 2, 0);
});

test("with reduced motion the photo is in place at once, and nothing moves by itself", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  const { gap, counter, loose, table } = hero(page);
  await page.clock.runFor(60_000);
  await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
  const gapAt = await centreOnTable(page, gap);
  await loose(1).tap();
  await page.clock.runFor(50);
  const photoAt = await centreOnTable(page, table.locator(".snap").last());
  expect(photoAt.x).toBeCloseTo(gapAt.x, 0);
  expect(photoAt.y).toBeCloseTo(gapAt.y, 0);
  await expect(counter).toHaveText("024");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the table shows a finished shape that opens the sample event", async ({ page }) => {
    await page.goto("/");
    const { table, counter, gap } = hero(page);
    await expect(counter).toHaveText(START_COUNT);
    await expect(table.locator(".snap")).toHaveCount(24);
    await expect(gap).toBeHidden();
    await expect(page.locator(".hand")).toBeHidden();
    await expect(table.getByRole("link", { name: "Open the sample event" })).toHaveAttribute("href", "/demo");
    await expect(page.locator(".hero-create").getByRole("link", { name: "Create an event" })).toBeVisible();
  });
});

const KINDS = [
  { kind: "birthday", path: "/birthdays", label: "Birthday", name: "Sam turns 30", says: "One candle to go. Drop yours in.", count: "023" },
  { kind: "race", path: "/races", label: "Race", name: "Harbour 10K", says: "One short at the finish line. Drop yours in.", count: "023" },
  { kind: "conference", path: "/conferences", label: "Conference", name: "Spring conference", says: "One seat left, front row. Drop yours in.", count: "023" },
  { kind: "trip", path: "/trips", label: "Trip", name: "Lisbon trip", says: "The last stop is yours. Drop yours in.", count: "020" },
  { kind: "work", path: "/work-events", label: "Work", name: "Office party", says: "The mirror ball is one short. Drop yours in.", count: "032" },
  { kind: "street", path: "/street-parties", label: "Street party", name: "Mill Lane street party", says: "One flag short. Drop yours in.", count: "023" },
];

async function expectKind(page: Page, { kind, label, name, says, count }: (typeof KINDS)[number]) {
  const { table, counter, loose } = hero(page);
  await expect(page.locator(".table-name")).toHaveText(name);
  await expect(page.locator(".table-says")).toHaveText(says);
  await expect(counter).toHaveText(count);
  await expect(table).toHaveAttribute("data-shape", kind);
  await expect(page.locator(`.sketch-${kind}`)).toHaveCSS("opacity", "1");
  for (const image of await table.locator(".snap img").all()) await expect(image).toHaveAttribute("src", new RegExp(`^/e/demo/${kind}/photos/`));
  expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--wrapper-cobalt").trim())).toBe("");
  await expect(page.locator(".hero-try").getByRole("link", { name: "Try the sample" })).toHaveAttribute("href", `/demo?kind=${kind}`);
  if (await page.getByRole("radiogroup", { name: "Kind of event" }).isVisible()) {
    await expect(page.getByRole("radio", { name: label })).toBeChecked();
    await expect(loose(1)).toHaveAttribute("data-src", new RegExp(`^/e/demo/${kind}/photos/`));
  }
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`choosing a kind of event, with motion set to ${reducedMotion}`, () => {
    test.use({ reducedMotion });

    test("a tap changes the shape, the address and the sample link", async ({ page }) => {
      await page.goto("/");
      for (const choice of KINDS) {
        await page.getByRole("radio", { name: choice.label }).tap();
        await expectKind(page, choice);
        await expect(page).toHaveURL(new RegExp(`${choice.path}$`));
      }
      await page.getByRole("radio", { name: "Wedding" }).tap();
      await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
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
        await expect(page.locator("#hero-news")).toHaveText(`${choice.name}: ${Number(choice.count)} photos on the table and one gap.`);
      }
      const { table, gap, counter } = hero(page);
      await gap.focus();
      await page.keyboard.press("Enter");
      await expect(table.locator(".snap").last().locator("img")).toHaveAttribute("src", /^\/e\/demo\/street\/photos\//);
      await expect(counter).toHaveText("024");
    });
  });
}

test("the photos of the other kinds load when the visitor reaches for the kinds, not before", async ({ page }) => {
  const others: string[] = [];
  page.on("request", (request) => { if (/\/e\/demo\/(birthday|race|conference|trip|work|street)\//.test(request.url())) others.push(request.url()); });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(others).toEqual([]);
  await page.getByRole("radio", { name: "Wedding" }).focus();
  await expect.poll(() => others.length).toBe(48);
});

test("a link opens on its kind, and the kind is kept after a reload", async ({ page }) => {
  await page.goto("/?for=trip");
  await expectKind(page, KINDS[3]!);
  await page.getByRole("radio", { name: "Work" }).tap();
  await expectKind(page, KINDS[4]!);
  await page.reload();
  await expectKind(page, KINDS[4]!);
  await page.goto("/?for=funeral");
  await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
});

test.describe("a link to a kind without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows that kind's shape and hides the kinds", async ({ page }) => {
    await page.goto("/?for=work");
    await expectKind(page, KINDS[4]!);
    await expect(page.locator(".hero-tabs")).toBeHidden();
  });
});

async function brokenWords(name: Locator): Promise<string[]> {
  return name.evaluate((el) => {
    const text = el.firstChild as Text;
    return [...text.data.matchAll(/\S+/g)]
      .filter((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        return range.getClientRects().length > 1;
      })
      .map((word) => word[0]);
  });
}

for (const viewport of [{ width: 1024, height: 768 }, { width: 1280, height: 680 }, { width: 1280, height: 900 }]) {
  test(`the event's name under the table keeps its words whole at ${viewport.width} by ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const name = page.locator(".table-name");
    const foot = page.locator(".table-foot");
    for (const kind of KINDS) {
      await page.goto(kind.path);
      await expect(name).toHaveText(kind.name);
      await expect(foot.locator(".hand")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await brokenWords(name), kind.name).toEqual([]);
      expect(await foot.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${kind.name} stays inside the caption`).toBe(true);
    }
    await hero(page).typed.fill("Rechtsschutzversicherungsgesellschaften");
    await expect(name).toHaveText(/^Rechtsschutz/);
    expect(await foot.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}
