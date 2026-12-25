import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("host page has no sideways scroll and tapping an event row opens the event", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'rows-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Row party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.locator(".link")).toHaveAttribute("data-link", /\/e\/[0-9a-f]+$/);
  await expect(host.locator(".qr svg")).toBeHidden();
  await host.getByRole("button", { name: "Show QR code" }).click();
  await expect(host.locator(".qr svg")).toBeVisible();
  await host.getByRole("button", { name: "Close" }).click();
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await goToHostPage(host, "Settings");
  const revoke = host.getByRole("button", { name: "Revoke link" });
  await expect(revoke.locator(".title")).toHaveCSS("color", "rgb(178, 59, 29)");
  expect((await revoke.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await revoke.click();
  await expect(host.locator("#revoke-sheet")).toBeVisible();
  await host.locator("#revoke-sheet").getByRole("button", { name: "Cancel" }).click();
  await expect(host.locator(".appbar + main > section.event")).toHaveCSS("border-top-width", "0px");

  await host.goto("/host");
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await host.getByRole("link", { name: `Manage ${name}` }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await host.getByRole("link", { name: "Open event" }).click();
  await expect(host).toHaveURL(/\/e\/[0-9a-f]+$/);
  await expect(host.getByRole("heading", { name })).toBeVisible();
});
