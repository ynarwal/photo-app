import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const BASE_URL = "http://localhost:8787";
const RUN = randomBytes(3).toString("hex");

test("print cards page renders the QR code and event name for each layout", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'cards-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Cards party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await host.getByRole("link", { name: "Print cards" }).click();

  for (const [layout, faces] of [["A6 card", 1], ["Tent card", 2], ["A4 sign", 1]] as const) {
    await host.getByRole("link", { name: layout }).click();
    await expect(host.locator(".sheet svg")).toHaveCount(faces);
    await expect(host.locator(".sheet h2").first()).toHaveText(name);
    await expect(host.locator(".sheet .how").first()).toHaveText("Scan to add your photos, no app needed");
  }
});
