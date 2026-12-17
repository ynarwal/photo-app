import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("an empty event name shows an error under the field and keeps the date", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'inline-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill("   ");
  await host.getByLabel("Date").fill("2027-02-03");
  await host.getByRole("button", { name: "Create event" }).click();

  const name = host.getByLabel("Event name");
  await expect(host.locator("#name-error")).toHaveText("Please enter an event name.");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS("border-top-color", "rgb(255, 92, 122)");
  await expect(host.getByLabel("Date")).toHaveValue("2027-02-03");
});
