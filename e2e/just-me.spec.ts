import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a Just me event lets the host add photos but shows viewers no upload controls", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'justme-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Hike ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByLabel("Just me").check();
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await host.goto(path);
  await expect(host.getByRole("button", { name: "Add photos" })).toBeVisible();
  await host.locator("#pick").setInputFiles([{ name: "h.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);

  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Add photos" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Mine" })).toHaveCount(0);
  await expect(page.locator("#name-sheet")).not.toBeVisible();
});

test("a viewer of a Just me event gives a name on their first like, then likes and comments", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'justme-react-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Walk ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByLabel("Just me").check();
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  await host.goto(path);
  await host.locator("#pick").setInputFiles([{ name: "h.png", mimeType: "image/png", buffer: PNG }]);
  await expect(host.locator("#grid figure")).toHaveCount(1);

  await page.goto(path);
  await page.locator("button.open").click();
  await page.locator("#like-full").click();
  const sheet = page.locator("#name-sheet");
  await expect(sheet.getByRole("heading", { name: "What’s your name?" })).toBeVisible();
  await sheet.getByLabel("Your name").fill("Cleo");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#like-full")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#like-full .n")).toHaveText("1");

  await page.locator("#comments-btn").click();
  await page.getByLabel("Add a comment").fill("Lovely");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator("#comments")).toContainText("Lovely");
  await expect(sheet).not.toBeVisible();
});

test("the host page of a Just me event hides print, approval, faces and upload stats; a normal event shows them", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'justme-host-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();

  async function createEvent(name: string, mode: "Just me" | "Everyone can add photos") {
    await host.goto("/host/new");
    await host.getByLabel("Event name").fill(name);
    await host.getByLabel("Date").fill("2027-01-15");
    await host.getByLabel(mode).check();
    await host.getByRole("button", { name: "Create event" }).click();
    await expect(host).toHaveURL(/\/host\/events\/\d+$/);
    // Approval comes with a paid plan; new events start free.
    runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/").pop()}`);
    await host.reload();
    await expect(host.locator("section.event")).toBeVisible();
  }

  await createEvent(`Solo ${RUN}`, "Just me");
  const share = host.locator(".sharecard");
  await expect(host.getByRole("link", { name: "Open event" })).toBeVisible();
  await expect(share.getByRole("button", { name: "Show QR code" })).toBeVisible();
  await expect(share.getByRole("link", { name: "Print kit" })).toBeVisible();
  await expect(host.locator("form.faces")).toHaveCount(0);
  await expect(host.locator("form.approval")).toHaveCount(0);
  await goToHostPage(host, "Stats");
  await expect(host.locator("#stat-first-upload")).toHaveCount(0);
  await expect(host.locator("#stat-failed-uploads")).toHaveCount(0);
  await expect(host.locator("#stats .tile-label").filter({ hasText: "Visitors" })).toHaveCount(1);

  await createEvent(`Party ${RUN}`, "Everyone can add photos");
  await expect(host.locator(".sharecard #show-qr")).toBeVisible();
  await expect(host.locator(".sharecard #cards")).toBeVisible();
  await expect(host.locator("form.faces")).toHaveCount(1);
  await expect(host.locator("form.approval")).toHaveCount(1);
  await goToHostPage(host, "Stats");
  await expect(host.locator("#stat-first-upload")).toBeVisible();
  await expect(host.locator("#stat-failed-uploads")).toBeVisible();
  await expect(host.locator("#stats .tile-label").filter({ hasText: "Guests" })).toHaveCount(1);
});
