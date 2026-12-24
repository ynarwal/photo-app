import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a photo the host stars shows up under Highlights for guests", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'stars-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Star party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Highlights" })).toBeHidden();

  await host.goto(path);
  await expect(host.locator("#grid figure")).toHaveCount(2);
  await host.locator("#grid button.open").first().click();
  await expect(host.locator("#star-full")).toHaveAttribute("aria-pressed", "false");
  await host.getByRole("button", { name: "Highlight", exact: true }).click();
  await expect(host.locator("#star-full")).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("#highlight-note")).toHaveText("Added to Highlights. Everyone at the event can see these.");
  await host.keyboard.press("Escape");
  await expect(host.getByRole("button", { name: "Highlights" })).toBeVisible();

  await page.reload();
  await expect(page.locator("#grid button.star")).toHaveCount(0);
  await page.getByRole("button", { name: "Highlights" }).click();
  await expect(page.locator("#grid figure:not([hidden])")).toHaveCount(1);
  await expect(page.getByText("Highlights are photos picked by the host.")).toBeVisible();
  const note = (await page.locator("#highlights-note").boundingBox())!;
  const toolbar = (await page.locator("#toolbar").boundingBox())!;
  expect(note.x).toBe(toolbar.x);
});

test("opening Highlights in a 300-photo event asks the server for just the highlights", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'star-pages-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Star pages ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Star pages ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
     INSERT INTO photos (id, event_id, guest_name, content_type, created_at, starred_at)
     SELECT 'sp${RUN}-' || i, ${eventId}, 'Cleo', 'image/jpeg', 1000 + i, CASE WHEN i <= 3 THEN 1 END FROM n`,
  );

  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(120);
  const fragments: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("fragment=1")) fragments.push(request.url());
  });

  await page.getByRole("button", { name: "Highlights" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(3);
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", "3 photos");
  expect(fragments).toHaveLength(1);
  expect(new URL(fragments[0]!).searchParams.get("starred")).toBe("1");

  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(120);
  await expect(page.locator("#counter")).toHaveAttribute("aria-label", "300 photos");
});

test("a star shows at once, ignores a second tap while it saves, and goes back when saving fails", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'star-now-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Star now ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await host.goto(new URL(link).pathname);
  await host.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(host.locator("#grid button.open")).toHaveCount(1);
  await host.locator("#grid button.open").click();

  const star = host.locator("#star-full");
  await expect(star).toHaveAttribute("aria-pressed", "false");
  let requests = 0;
  let answer: () => void = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await host.route("**/star", async (route) => {
    requests += 1;
    await held;
    await route.fulfill({ status: 500, body: "no" });
  });

  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  answer();
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await expect(host.locator("#toast")).toHaveText("Couldn’t add the photo to Highlights.");
  expect(requests).toBe(1);
});
