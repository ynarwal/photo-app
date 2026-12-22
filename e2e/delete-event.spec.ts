import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("a host deletes an event after confirming, and its link stops working", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'delete-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Delete party ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const link = await host.locator("section.event .link").getAttribute("data-link");
  const guestPath = new URL(link!).pathname;
  const sheet = host.locator("#delete-event-sheet");

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: "Delete event" }).click();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();
  expect((await host.request.get(guestPath)).status()).toBe(200);

  await host.getByRole("button", { name: "Delete event" }).click();
  await sheet.getByRole("button", { name: "Delete event and photos" }).click();
  await expect(host).toHaveURL(/\/host$/);
  await expect(host.locator("#toast")).toHaveText("Event deleted.");
  await expect(host.getByText(name)).toHaveCount(0);
  expect((await host.request.get(guestPath)).status()).toBe(404);
  await host.reload();
  await expect(host.locator("#toast")).toBeHidden();
  await context.close();
});
