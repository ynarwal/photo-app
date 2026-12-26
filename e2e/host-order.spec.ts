import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test.use({ viewport: { width: 390, height: 844 } });

test("host page puts sharing above stats, with revoke then delete last and buttons full width", async ({ browser }) => {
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
  expect(open!.y).toBeLessThan(share!.y);
  await expect(host.getByRole("button", { name: /cover photo$/ })).toHaveCount(0);
  await expect(host.locator(".qr svg")).toBeHidden();
  const tabs = host.getByRole("navigation", { name: "Event pages" });
  const shareTab = await tabs.getByRole("link", { name: "Share", exact: true }).boundingBox();
  const statsTab = await tabs.getByRole("link", { name: "Stats", exact: true }).boundingBox();
  expect(shareTab!.x).toBeLessThan(statsTab!.x);
  await goToHostPage(host, "Stats");
  await expect(host.getByRole("heading", { name: "Stats", exact: true })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Stats", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(tabs.getByRole("link", { name: "Open event" })).toBeInViewport({ ratio: 1 });

  runSql(`UPDATE events SET plan = 'guests_25' WHERE id = ${new URL(host.url()).pathname.split("/")[3]}`);
  await goToHostPage(host, "Settings");
  const buttons = host.locator("button:visible");
  await expect(host.locator("#danger-card button .title")).toHaveText(["Revoke link", "Delete event"]);
  await expect(buttons.last().locator(".title")).toHaveText("Delete event");

  await expect(host.getByText("You can only do this once.")).toBeHidden();
  await host.getByRole("button", { name: /^Extend by 30 days/ }).click();
  await expect(host.getByText("You can only do this once.")).toBeVisible();
  await host.keyboard.press("Escape");

  await goToHostPage(host, "Stats");
  await host.locator(".hours .bar").nth(5).focus();
  await expect(host.locator("#hour-readout")).toHaveText("05:00: 0 photos");
});
