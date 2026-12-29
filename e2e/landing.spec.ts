import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

test.use({ viewport: { width: 360, height: 740 } });

test("the sign-in pop-up shows an error, then Check your email, on the same URL", async ({ page }) => {
  let reply = { status: 502, json: { ok: false, message: "We couldn’t send the email. Please try again." } };
  await page.route("**/login", (route) => (route.request().method() === "POST" ? route.fulfill(reply) : route.continue()));
  await page.goto("/");
  const url = page.url();
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill("host@example.com");
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByRole("alert")).toContainText("couldn’t send");
  reply = { status: 200, json: { ok: true, message: "We sent you a sign-in link." } };
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(page.url()).toBe(url);
});

test("the landing page opens a sign-in pop-up", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Everyone’s photos, all in one place." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  await expect(page.getByRole("dialog", { name: "Create your event" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});

test("the FAQ answers venue wifi, upload limits and photo deletion", async ({ page }) => {
  await page.goto("/");
  await page.getByText("What if wifi is bad?").click();
  await expect(page.getByText("try again when the signal comes back")).toBeVisible();
  await page.getByText("Can guests delete their photos?").click();
  await expect(page.getByText("the host can delete any photo")).toBeVisible();
  await page.goto("/pricing");
  await expect(page.getByText("Is there a limit on uploads?")).toBeVisible();
  await expect(page.getByText("500 photos an hour")).toBeVisible();
  await expect(page.getByText("An event holds up to 2,000 photos if it’s free")).toBeVisible();
});

test("a question compares the app with a group chat in three plain claims", async ({ page }) => {
  await page.goto("/");
  const question = page.locator("section.faq details", { hasText: "Isn’t a group chat enough?" });
  await expect(question).toHaveCount(1);
  await question.locator("summary").click();
  await expect(question.locator("p")).toBeVisible();
  await expect(question).toContainText("shrink photos");
  await expect(question).toContainText("phone number");
  await expect(question).toContainText("every photo is in one grid");
  await expect(page.locator("section.faq")).toContainText("every photo in one zip");
  await expect(page.locator("section.chat")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the FAQ says it works for trips and birthdays, with the Just me mode", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section.faq");
  await expect(section.getByRole("heading", { name: "Answers before you ask" })).toBeVisible();
  await section.getByText("Does it work for trips or birthdays?").click();
  await expect(section).toContainText("a group of people and a lot of phones");
  await expect(section.getByText("Turn on Just me")).toBeVisible();
  await expect(section).toContainText("only you can add them");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the steps section shows three pictures that fit a 360px screen", async ({ page }) => {
  await page.goto("/");
  const pictures = page.locator(".steps .pic");
  await expect(pictures).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const box = await pictures.nth(i).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the steps start with the host's sign and QR code, and the code follows the kind of event", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".steps .step-text")).toHaveText([
    "Create an event and get a link and QR code.",
    "Guests scan it, type their name and add photos.",
    "Everyone can see and download every photo, unless you hold some back.",
  ]);
  const first = page.locator(".steps .pic").first();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator(".sign-code svg")).toBeVisible();
  await expect(first.getByText("Scan to add your photos")).toBeVisible();
  const servedCode = (await first.locator(".sign-code").boundingBox())!;
  await page.getByRole("radio", { name: "Trip" }).check();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator(".sign b")).toHaveText("Lisbon trip");
  await expect(first.locator(".sign-code img")).toHaveAttribute("src", "/e/demo/trip/qr.svg");
  await expect(first.locator(".sign-code img")).toBeVisible();
  const tripCode = (await first.locator(".sign-code").boundingBox())!;
  expect(Math.abs(tripCode.height - servedCode.height)).toBeLessThan(3);
});

test("the questions open on what the small-things tiles used to say, and the tiles and old lists are gone", async ({ page }) => {
  await page.goto("/");
  const questions = page.locator("section.faq details");
  const facts = [
    ["What if wifi is bad?", "try again when the signal comes back"],
    ["Can guests find photos they’re in?", "their own phone finds the photos they’re in"],
    ["Can I approve photos first?", "nothing appears until you’ve seen it"],
    ["Do I get the original files?", "every photo in one zip"],
    ["Who can see the photos?", "make it invite-only"],
    ["Can I set it up early?", "a last call for the MC"],
    ["Can I set it up early?", "photos land in their own album"],
    ["Can I set it up early?", "up to 10 photos in all until the day before its date"],
    ["Do guests need an app?", "nothing you do is saved"],
  ] as const;
  for (const [question, fact] of facts) {
    const row = questions.filter({ hasText: question });
    if (!(await row.evaluate((el: HTMLDetailsElement) => el.open))) await row.locator("summary").click();
    await expect(row.getByText(fact)).toBeVisible();
  }
  await expect(page.locator(".tile-grid, .tile")).toHaveCount(0);
  await expect(page.locator(".closing").getByRole("link", { name: "Try the sample" })).toHaveAttribute("href", "/demo");
  await expect(page.getByRole("heading", { name: "What guests get" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What hosts get" })).toHaveCount(0);
  await expect(page.locator(".gets")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a 16:9 slideshow frame shows the sample event's name and QR code and opens the sample", async ({ page }) => {
  await page.goto("/");
  const frame = page.locator(".slide-frame");
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("href", "/demo");
  await expect(frame.locator(".slide-corner b")).toHaveText("Maya & Theo’s wedding");
  await expect(frame.locator(".slide-qr svg")).toBeVisible();
  const box = (await frame.boundingBox())!;
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a table tent for the sample event shows its name, QR code and link", async ({ page }) => {
  await page.goto("/");
  const tent = page.locator(".tent");
  await tent.scrollIntoViewIfNeeded();
  await expect(tent.getByRole("heading", { name: "Maya & Theo’s wedding" })).toBeVisible();
  await expect(tent.locator(".tent-qr svg")).toBeVisible();
  await expect(tent.locator(".tent-how")).toHaveText("Scan to add your photos, no app needed");
  await expect(tent.locator(".tent-url")).toContainText("/demo");
  await expect(tent.locator(".tent-url")).not.toContainText("/e/demo");
  const box = (await tent.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a bar with both actions shows after the hero and hides over the closing call to action", async ({ page }) => {
  await page.goto("/");
  const bar = page.locator(".sticky-bar");
  await expect(bar).toBeHidden();
  await page.locator(".table").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.querySelector("header.band")!.getBoundingClientRect().height + 200));
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link", { name: "Create an event" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Try the sample" })).toHaveAttribute("href", "/demo");
  const box = (await bar.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(740, 0);
  await page.locator("section.closing").scrollIntoViewIfNeeded();
  await expect(bar).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).toBeHidden();
});

test("a returning host can tap Sign in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
});

test("the Create an event pill is visible without scrolling on a phone", async ({ page }) => {
  await page.goto("/");
  const box = await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(740);
});

for (const [width, height] of [[360, 740], [1000, 780], [1280, 800]] as const) {
  test(`what it costs shows on the first screen, just under Create an event, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const price = page.getByText("Free for up to 10 guests. Pay once for more. Guests never pay.");
    await expect(price).toBeVisible();
    const button = (await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).boundingBox())!;
    const [first, last] = [(await price.locator("span").first().boundingBox())!, (await price.locator("span").last().boundingBox())!];
    expect(first.y - (button.y + button.height)).toBeGreaterThanOrEqual(0);
    expect(first.y - (button.y + button.height)).toBeLessThan(32);
    expect(Math.abs(first.x - button.x)).toBeLessThan(1);
    expect(last.y + last.height).toBeLessThanOrEqual(height);
  });
}

for (const width of [320, 375, 600, 900, 1000, 1199, 1200, 1757]) {
  test(`what it costs takes no room from either button at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const create = (await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).boundingBox())!;
    const sample = (await page.locator(".hero-try").getByRole("link", { name: "Try the sample" }).boundingBox())!;
    const isPhone = width < 600;
    const across = isPhone ? width - 40 : 160;
    expect(create.width).toBeGreaterThanOrEqual(isPhone ? across : 195);
    expect(sample.width).toBeGreaterThanOrEqual(across - 1);
    expect([create.height, sample.height]).toEqual([52, 52]);
    const price = page.locator(".hero-price span");
    for (const sentence of await price.all()) {
      const words = (await sentence.boundingBox())!;
      for (const button of [create, sample]) {
        const isBeside = words.x + words.width <= button.x || button.x + button.width <= words.x;
        const isAboveOrBelow = words.y + words.height <= button.y || button.y + button.height <= words.y;
        expect(isBeside || isAboveOrBelow).toBe(true);
      }
    }
  });
}

test("the originals section says downloads are full size, with iPhone photos as JPEGs", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("section.originals")).toContainText("the file they added, or a full-size JPEG for iPhone photos");
});

test("the cobalt band is at the top and the photos come before the steps", async ({ page }) => {
  await page.goto("/");
  const band = await page.locator("header.band").boundingBox();
  expect(band!.y).toBe(0);
  expect(band!.y + band!.height).toBeLessThanOrEqual(740);
  const table = await page.locator(".table").boundingBox();
  const how = await page.getByRole("heading", { name: "Share one code, guests add photos" }).boundingBox();
  expect(table!.y).toBeLessThan(how!.y);
});

for (const width of [360, 1280]) {
  test(`the hero sits full width on the ground with the headline and sign-in inside at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const band = page.locator("header.band");
    const style = await band.evaluate((el) => {
      const css = getComputedStyle(el);
      const token = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
      const probe = document.createElement("i");
      probe.style.color = token;
      document.body.append(probe);
      const ground = getComputedStyle(probe).color;
      probe.remove();
      return { background: css.backgroundColor, ground, border: css.borderBottomWidth };
    });
    expect(style.background).toBe(style.ground);
    expect(style.border).toBe("0px");
    const box = await band.boundingBox();
    expect(box!.x).toBe(0);
    expect(box!.width).toBe(width);
    await expect(band.getByRole("heading", { name: "Everyone’s photos, all in one place." })).toBeVisible();
    const hero = page.locator(".landing .hero");
    await expect(hero.getByRole("link", { name: "Create an event" })).toBeVisible();
    await expect(hero.getByRole("link", { name: "Try the sample" })).toBeVisible();
    const signIn = band.getByRole("link", { name: "Sign in" });
    const menu = band.getByRole("button", { name: "Menu" });
    await expect(width < 900 ? menu : signIn).toBeVisible();
    await expect(width < 900 ? signIn : menu).toBeHidden();
    await expect(band.getByText("Make a page for your wedding, party or trip, and guests add photos from their phones by scanning a code, with no app to install.")).toBeVisible();
    await expect(page.locator(".promises")).toHaveCount(0);
    await expect(page.locator(".appbar")).toHaveCount(0);
  });
}

for (const [width, size] of [[360, 52], [1280, 79.36]]) {
  test(`the headline is thin sentence-case Alumni Sans at ${size}px at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1, name: "Everyone’s photos, all in one place." });
    const style = await h1.evaluate((el) => {
      const css = getComputedStyle(el);
      return { family: css.fontFamily, size: css.fontSize, transform: css.textTransform, weight: css.fontWeight };
    });
    expect(style.family.replace(/"/g, "")).toMatch(/^Alumni Sans/);
    expect(style.size).toBe(`${size}px`);
    expect(style.transform).toBe("none");
    expect(style.weight).toBe("200");
  });
}

for (const [scheme, token] of [["dark", "--body-black"], ["light", "--print-white"]] as const) {
  test(`below the band the landing sits on ${token} in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    const colors = await page.evaluate((name) => {
      const probe = document.createElement("i");
      probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      document.body.append(probe);
      const expected = getComputedStyle(probe).color;
      probe.remove();
      return { background: getComputedStyle(document.body).backgroundColor, expected };
    }, token);
    expect(colors.background).toBe(colors.expected);
  });
}

async function servedSampleCount(page: { request: { get(url: string): Promise<{ text(): Promise<string> }> } }): Promise<string> {
  const html = await (await page.request.get("/")).text();
  return html.match(/id="counter"[^>]*>(\d{3})</)![1]!;
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the landing counter rolls up and ends on the sample count", async ({ page }) => {
    const count = await servedSampleCount(page);
    const start = String(Math.max(0, Number(count) - 5)).padStart(3, "0");
    // A paused clock, so the roll can't finish on its own before the first check.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.goto("/");
    await expect(page.locator("#counter")).toHaveText(start);
    await page.clock.runFor(900);
    await expect(page.locator("#counter")).toHaveText(count);
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the landing counter shows the sample count at once", async ({ page }) => {
    const count = await servedSampleCount(page);
    await page.goto("/");
    await expect(page.locator("#counter")).toHaveText(count, { timeout: 100 });
  });
});

test("the table holds every photo, the count, three photos to drop in and a gap that works", async ({ page }) => {
  await page.goto("/");
  const table = page.locator(".table");
  await expect(table.getByRole("button", { name: "Add a photo to the gap" })).toBeEnabled();
  await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
  await expect(page.locator("#counter")).toBeVisible();
  await expect(page.locator(".table-says")).toHaveText("The rings are one short. Drop yours in.");
  await expect(table.locator(".snap")).toHaveCount(23);
  await expect(page.getByRole("button", { name: /^Add photo \d of 3$/ })).toHaveCount(3);
  const tableBox = (await table.boundingBox())!;
  for (const print of await table.locator(".snap, #add").all()) {
    const box = (await print.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(tableBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(tableBox.x + tableBox.width + 1);
  }
});

test("the kinds above the table change it between a wedding, a trip and a birthday", async ({ page }) => {
  await page.goto("/");
  const title = page.locator(".table-name");
  const wedding = page.getByRole("radio", { name: "Wedding" });
  await expect(wedding).toBeChecked();
  await expect(title).toHaveText("Maya & Theo’s wedding");
  await page.getByRole("radio", { name: "Trip" }).check();
  await expect(title).toHaveText("Lisbon trip");
  await expect(page.getByRole("radio", { name: "Trip" })).toBeChecked();
  await page.getByRole("radio", { name: "Birthday" }).check();
  await expect(title).toHaveText("Sam turns 30");
  await wedding.check();
  await expect(title).toHaveText("Maya & Theo’s wedding");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the table shows the wedding with no gap, and no kinds to choose", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".table-name")).toHaveText("Maya & Theo’s wedding");
    await expect(page.locator(".hero-tabs")).toBeHidden();
  });
});

test("the footer has the app name, a sample link and the lost-guest line, reachable by keyboard", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.locator(".wordmark")).toHaveText("everyone.camera");
  await expect(footer).toContainText("Looking for an event?");
  const sample = footer.getByRole("link", { name: "Sample event" });
  await expect(sample).toHaveAttribute("href", "/demo");
  await sample.focus();
  await expect(sample).toBeFocused();
});

test("the footer opens the privacy page, which says what is stored and when it is deleted", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await expect(page.getByText("Last updated")).toBeVisible();
  await expect(page.getByText("30 days after its last day, and a paid event 90 days after")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the footer opens the terms page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Terms" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { name: "Terms" })).toBeVisible();
  await expect(page.getByText("Last updated")).toBeVisible();
  await expect(page.getByText("offered as is")).toBeVisible();
  await expect(page.getByText("An event is free while up to 10 guests add photos or notes.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Refunds" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the headline stays whole at 320px",async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1, name: "Everyone’s photos, all in one place." });
  const fits = await h1.evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [320, 360, 390]) {
  test(`the headline breaks after its comma, into two lines, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    const headline = page.getByRole("heading", { level: 1, name: "Everyone’s photos, all in one place." });
    await page.evaluate(() => document.fonts.ready);
    const box = await headline.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      const rects = [...text.getClientRects()].filter((rect) => rect.width > 0);
      return { lines: new Set(rects.map((rect) => Math.round(rect.top))).size, right: Math.max(...rects.map((rect) => rect.right)) };
    });
    expect(box.lines).toBe(2);
    expect(box.right).toBeLessThanOrEqual(width);
  });
}

test("the closing call to action is a full-width section on the ground with two buttons", async ({ page }) => {
  await page.goto("/");
  const closing = page.locator("section.closing");
  await closing.scrollIntoViewIfNeeded();
  await expect(closing).toHaveCSS("background-color", "rgb(248, 248, 248)");
  await expect(closing.getByRole("heading")).toHaveCount(1);
  await expect(closing.getByRole("link")).toHaveCount(2);
  const box = await closing.boundingBox();
  expect(box!.x).toBe(0);
  expect(box!.width).toBe(360);
});

test("a QR code to the sample event shows at 1280px and not at 390px", async ({ page }) => {
  const scan = page.getByRole("link", { name: "Scan to try it on your phone" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(scan).toBeVisible();
  await expect(scan.locator("svg")).toBeVisible();
  await expect(scan).toHaveAttribute("href", "/demo");
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(scan).toBeHidden();
});

test("the FAQ says free photos are kept for 30 days and paid ones for 90, with a zip download", async ({ page }) => {
  await page.goto("/");
  const line = page.locator("section.faq details", { hasText: "How long are photos kept?" });
  await expect(line).toContainText("deleted 30 days after its last day, and a paid event after 90 days");
  await expect(line).toContainText("zip");
});

test("the price list shows every tier with its price and fits the phone", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section.pricing");
  await expect(section.getByRole("heading", { name: "Small events are free. Bigger ones pay once." })).toBeVisible();
  const rows = section.locator(".price-list li");
  await expect(rows).toHaveText(["10 guestsFree", "25 guests$2.49", "50 guests$7.49", "Over 50 guests$22.99"]);
  await expect(section.getByRole("link", { name: "See what’s included" })).toHaveAttribute("href", "/pricing");
  await expect(section.getByRole("link", { name: "See event packs" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/pricing");
  await expect(page.locator("section.price-includes")).toContainText("Just looking never counts.");
});

test("every section follows the kind of event chosen at the top", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Trip" }).check();
  const names = page.locator('main [data-say="name"]');
  await expect(names.first()).toHaveText("Lisbon trip");
  for (const name of await names.all()) await expect(name).toHaveText("Lisbon trip");
  await page.locator("section.print").scrollIntoViewIfNeeded();
  await expect(page.locator(".tent h3")).toHaveText("Lisbon trip");
  await expect(page.locator(".tent-url")).toContainText("/demo?kind=trip");
  for (const place of await page.locator("[data-code] img").all()) await expect(place).toHaveAttribute("src", "/e/demo/trip/qr.svg");
  for (const link of await page.locator('a[href^="/demo"]').all()) await expect(link).toHaveAttribute("href", "/demo?kind=trip");
  for (const photo of await page.locator("img[data-photo]").all()) await expect(photo).toHaveAttribute("src", /^\/e\/demo\/trip\/photos\//);
  await expect(page.locator(".access .counter")).toHaveText("008");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the sticky bar steps aside for the button that creates the visitor's own event", async ({ page }) => {
  await page.goto("/");
  await page.locator("section.access").scrollIntoViewIfNeeded();
  await page.locator(".tent-create").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(page.locator(".sticky-bar")).toBeHidden();
  await page.locator("section.faq").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await expect(page.locator(".sticky-bar")).toBeVisible();
});

test("the top bar's link takes clicks on a wide screen, where the photo table sits beside it", async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 755 });
  await page.goto("/");
  await page.locator(".landing .brand").getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
});

type HeaderLink = { name: string; left: number; right: number; height: number; wordsEnd: number; lines: number };

function headerLinks(page: Page): Promise<HeaderLink[]> {
  return page.locator(".landing .brand :is(a, button)").evaluateAll((links) =>
    links.filter((link) => link.checkVisibility()).map((link) => {
      const range = document.createRange();
      range.selectNodeContents(link);
      const words = range.getBoundingClientRect();
      const { left, right, height } = link.getBoundingClientRect();
      const lines = Math.round(words.height / parseFloat(getComputedStyle(link).fontSize));
      return { name: link.textContent ?? "", left, right, height, wordsEnd: words.right, lines };
    }),
  );
}

for (const width of [320, 360, 375, 900, 1280]) {
  test(`a signed-in host's header links stay apart, on one line and level with the page edge at ${width}px`, async ({ page, context }) => {
    const token = randomBytes(32).toString("hex");
    runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', 'header-${width}@example.com', ${Date.now() + 3600_000})`);
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    await page.setViewportSize({ width, height: 740 });
    const names = width < 900 ? ["everyone.camera", "Menu"] : ["everyone.camera", "Pricing", "Gift an event", "For organisers", "Your events"];
    for (const path of ["/", "/pricing"]) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const links = await headerLinks(page);
      expect(links.map((link) => link.name)).toEqual(names);
      links.forEach((link, i) => {
        expect(link.lines, `${link.name} on ${path}`).toBe(1);
        expect(link.height, `${link.name} on ${path}`).toBeGreaterThanOrEqual(44);
        const next = links[i + 1];
        if (next) expect(next.left - link.right, `space after ${link.name} on ${path}`).toBeGreaterThanOrEqual(8);
      });
      const pageEdge = await page.locator(".landing .band").evaluate((band) => band.getBoundingClientRect().right - parseFloat(getComputedStyle(band).paddingRight));
      expect(Math.abs((links.at(-1)?.wordsEnd ?? 0) - pageEdge), `where the last link's words end on ${path}`).toBeLessThan(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
