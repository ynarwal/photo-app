import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("a host renames an event and changes its date", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'rename-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Wedng ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Name and date/ }).click();
  await host.getByRole("textbox", { name: "Event name" }).fill(`Wedding ${RUN}`);
  await host.getByLabel("Date", { exact: true }).fill("2027-02-20");
  await host.locator(".details").getByRole("button", { name: "Save" }).click();

  await expect(host.getByRole("heading", { level: 1 })).toHaveText(`Wedding ${RUN}`);
  await expect(host.locator(".dateline")).toContainText("20 Feb");
  await expect(host.locator("#toast-message")).toHaveText(/^Saved\. Photos are now kept until Mon 22 Mar( 2027)?\.$/);
  await expect(host).toHaveURL(/\/settings$/);
});
