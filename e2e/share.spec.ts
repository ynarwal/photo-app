import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const WIDTH = 200;

test.use({ viewport: { width: WIDTH, height: 740 } });

test("host sees Share only when the browser can share, and the QR fits the screen", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'share-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: { width: WIDTH, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Share party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const card = host.locator("section.event");
  await expect(card.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Share" })).toBeHidden();
  const qr = await card.locator(".qr svg").boundingBox();
  expect(qr!.width).toBeLessThanOrEqual(WIDTH);

  await host.addInitScript(() => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    navigator.share = async (data) => {
      shared.push(data);
    };
  });
  await host.reload();
  const link = await card.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);
  await card.getByRole("button", { name: "Share" }).click();
  const shared = await host.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([{ title: name, text: name, url: link }]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`QR tile is white in ${scheme} mode and Copy puts the full link on the clipboard`, async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'tile-${scheme}-${RUN}@example.com', ${Date.now() + 3600_000})`;
    execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
    const context = await browser.newContext({ viewport: { width: 390, height: 740 }, colorScheme: scheme });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto("/host/new");
    await host.getByLabel("Event name").fill(`Tile ${scheme} ${RUN}`);
    await host.getByLabel("Date").fill("2027-01-15");
    await host.getByRole("button", { name: "Create event" }).click();
    const card = host.locator("section.event");
    await expect(card.locator(".qr .tile")).toHaveCSS("background-color", "rgb(255, 255, 255)");

    const link = await card.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);
    await card.getByRole("button", { name: "Copy link" }).click();
    await expect(host.getByRole("status")).toHaveText("Copied");
    expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(link);
  });
}
