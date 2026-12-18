import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const MATERIAL = "rgba(248, 248, 248, 0.92)";

async function hostOnCardsPage(browser: import("@playwright/test").Browser, name: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'cards-${name}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await host.getByRole("link", { name: "Print kit" }).click();
  return host;
}

test("print cards page renders the QR code and event name for each layout", async ({ browser }) => {
  const host = await hostOnCardsPage(browser, "Cards party");
  const name = `Cards party ${RUN}`;

  for (const [layout, faces] of [["Cards", 1], ["Table tent", 2], ["Welcome sign", 1]] as const) {
    await host.getByRole("link", { name: layout, exact: true }).click();
    await expect(host.locator(".sheet svg")).toHaveCount(faces);
    await expect(host.locator(".sheet h2").first()).toHaveText(name);
    await expect(host.locator(".sheet .how").first()).toHaveText("Scan to add your photos, no app needed");
  }
});

test("cards page has the top bar and a card preview in each size's proportions", async ({ browser }) => {
  const host = await hostOnCardsPage(browser, "Shape");
  await expect(host.locator(".appbar")).toHaveCSS("background-color", MATERIAL);

  for (const [layout, ratio] of [["Cards", 105 / 148], ["Table tent", 297 / 210], ["Welcome sign", 210 / 297]] as const) {
    await host.getByRole("link", { name: layout, exact: true }).click();
    const box = await host.locator(".sheet").boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(ratio, 1);
    if (layout === "Cards") await expect(host.locator(".sheet .url").first()).not.toContainText(/[0-9a-f]{12}/);
    else await expect(host.locator(".sheet .url").first()).toContainText(new RegExp(`${new URL(BASE_URL).host}/e/[0-9a-f]{32}`));
  }
});
