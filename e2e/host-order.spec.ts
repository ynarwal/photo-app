import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test.use({ viewport: { width: 390, height: 844 } });

test("host page puts sharing above stats, with revoke last and buttons full width", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'order-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Order party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  const open = await host.getByRole("link", { name: "Open event" }).boundingBox();
  const share = await host.getByRole("heading", { name: "Share with guests" }).boundingBox();
  const stats = await host.getByRole("heading", { name: "Stats", exact: true }).boundingBox();
  expect(open!.y).toBeLessThan(share!.y);
  expect(share!.y).toBeLessThan(stats!.y);
  await expect(host.getByText("Add a cover photo")).toBeVisible();
  await expect(host.locator(".qr svg")).toBeHidden();

  const buttons = host.locator("button:visible");
  await expect(buttons.last()).toHaveText("Revoke link");

  const extend = await host.getByRole("button", { name: "Extend by 90 days" }).boundingBox();
  const revoke = await host.getByRole("button", { name: "Revoke link" }).boundingBox();
  expect(Math.round(extend!.width)).toBe(Math.round(revoke!.width));
  await expect(host.getByText("You can only do this once.")).toBeVisible();

  await host.locator(".hours .bar").nth(5).focus();
  await expect(host.locator("#hour-readout")).toHaveText("05:00 UTC: 0 photos");
});
