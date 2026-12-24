import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PHOTO_COUNT = 30;
const SCROLL_SLACK = 12;
const CHIP_SLACK = 60;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: VIEWPORT });

async function watch(page: Page) {
  let navigations = 0;
  page.on("load", () => navigations++);
  await page.evaluate(() => {
    (window as unknown as { marker: string }).marker = "same-page";
  });
  return async () => {
    expect(navigations).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { marker?: string }).marker)).toBe("same-page");
  };
}

// The band collapsing moves the page; it has stopped once two frames pass at the same position.
async function settledScrollY(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    let last = -1;
    while (window.scrollY !== last) {
      last = window.scrollY;
      await frame();
      await frame();
    }
    return last;
  });
}

// Playwright's own click scrolls the target into view, which would hide a lost scroll position.
async function tap(page: Page, selector: string) {
  await page.locator(selector).evaluate((el) => (el as HTMLElement).click());
}

test("sort, filter, Mine, albums and the name sheet update the page in place", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'inplace-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`In place party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const guestContext = await browser.newContext({ viewport: VIEWPORT });
  const guest = await guestContext.newPage();
  await guest.goto(path);
  await joinAs(guest, "Bob");
  await guest.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(guest.locator("#grid figure")).toHaveCount(1);

  await host.goto(path);
  const files = Array.from({ length: PHOTO_COUNT }, (_, i) => ({ name: `h${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await host.locator("#pick").setInputFiles(files);
  await expect(host.locator("#grid figure")).toHaveCount(PHOTO_COUNT + 1, { timeout: 60_000 });
  await host.reload();

  const verifyStayed = await watch(host);
  const scrollY = () => host.evaluate(() => window.scrollY);
  await host.evaluate(() => window.scrollTo(0, 400));
  await expect(host.locator("#top")).toHaveClass(/compact/);
  const before = await settledScrollY(host);
  expect(before).toBeGreaterThan(100);
  // A chip row appearing or going away moves the tiles by its own height, and the browser follows them.
  const held = async (slack = SCROLL_SLACK) => expect(Math.abs((await scrollY()) - before)).toBeLessThan(slack);

  await tap(host, "#tabs .tab[data-album=mine]");
  await expect(host.locator("#grid figure")).toHaveCount(PHOTO_COUNT);
  await expect(host).toHaveURL(/mine=1/);
  await expect(host.locator('#tabs .tab[data-album=mine]')).toHaveAttribute("aria-pressed", "true");
  await held();

  await tap(host, "#filter-btn");
  await tap(host, '#view input[value="oldest"]');
  await expect(host).toHaveURL(/sort=oldest/);
  await expect(host.locator("#chips .chip")).toHaveText("Oldest ×");
  await expect(host.locator("#filter-sheet")).not.toHaveAttribute("open", "");
  await held(CHIP_SLACK);

  await tap(host, '#chips .chip[data-clear="sort"]');
  await expect(host.locator("#chips .chip")).toHaveCount(0);
  await expect(host).not.toHaveURL(/sort=/);
  await held(CHIP_SLACK);

  await tap(host, "#tabs .tab[data-album='']");
  await expect(host.locator("#grid figure")).toHaveCount(PHOTO_COUNT + 1);
  await expect(host).not.toHaveURL(/mine=/);
  await held();

  await tap(host, "#filter-btn");
  await tap(host, '#view input[value="Bob"]');
  await expect(host.locator("#grid figure")).toHaveCount(1);
  await expect(host.locator("#chips .chip")).toHaveText("By Bob ×");
  await tap(host, "#filter-btn");
  await tap(host, '#view input[value=""]');
  await expect(host.locator("#grid figure")).toHaveCount(PHOTO_COUNT + 1);
  await host.evaluate(() => window.scrollTo(0, 400));

  await tap(host, "#filter-btn");
  await tap(host, "#album-new");
  await host.locator("#album-name-input").fill("Ceremony");
  await tap(host, "#album-name-form button[type=submit]");
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums", "Ceremony"]);
  await expect(host.locator("#tabs .tab", { hasText: "Ceremony" })).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("#filter-sheet")).not.toHaveAttribute("open", "");

  await tap(host, "#filter-btn");
  await tap(host, "#album-rename");
  await expect(host.locator("#album-name-save")).toHaveText("Rename album");
  await host.locator("#album-name-input").fill("Vows");
  await tap(host, "#album-name-form button[type=submit]");
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums", "Vows"]);
  await expect(host.locator("#tabs .tab", { hasText: "Vows" })).toHaveAttribute("aria-pressed", "true");

  await tap(host, "#album-delete");
  await tap(host, "#album-delete-confirm");
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums"]);
  await expect(host.locator("#filter-sheet")).toHaveAttribute("open", "");
  await verifyStayed();

  await host.reload();
  await expect(host.locator("#tabs .tab")).toHaveText(["All photos", "Mine", "Albums"]);

  const verifyGuestStayed = await watch(guest);
  await guest.locator("#me").click();
  await expect(guest.locator("#me-sheet")).toHaveAttribute("open", "");
  await expect(guest.locator("#me-sheet").getByLabel("Your name")).toHaveValue("Bob");
  await verifyGuestStayed();
});
