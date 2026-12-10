import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");
const COBALT = "rgb(31, 79, 216)";

async function hostOnCardsPage(browser: import("@playwright/test").Browser, name: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'cards-${name}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await host.getByRole("link", { name: "Print cards" }).click();
  return host;
}

test("print cards page renders the QR code and event name for each layout", async ({ browser }) => {
  const host = await hostOnCardsPage(browser, "Cards party");
  const name = `Cards party ${RUN}`;

  for (const [layout, faces] of [["A6 card", 1], ["Tent card", 2], ["A4 sign", 1]] as const) {
    await host.getByRole("link", { name: layout }).click();
    await expect(host.locator(".sheet svg")).toHaveCount(faces);
    await expect(host.locator(".sheet h2").first()).toHaveText(name);
    await expect(host.locator(".sheet .how").first()).toHaveText("Scan to add your photos, no app needed");
  }
});

test("cards page has the cobalt band and a card preview in each size's proportions", async ({ browser }) => {
  const host = await hostOnCardsPage(browser, "Shape");
  await expect(host.locator(".appbar")).toHaveCSS("background-color", COBALT);

  for (const [layout, ratio] of [["A6 card", 105 / 148], ["Tent card", 297 / 210], ["A4 sign", 210 / 297]] as const) {
    await host.getByRole("link", { name: layout }).click();
    const box = await host.locator(".sheet").boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(ratio, 1);
    await expect(host.locator(".sheet .url").first()).not.toContainText(/[0-9a-f]{12}/);
  }
});
