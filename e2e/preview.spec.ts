import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("a host previews the event as a guest sees it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'preview-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Preview ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const eventPage = host.url();

  await host.getByRole("link", { name: "See it as a guest" }).click();
  await expect(host).toHaveURL(/\/e\/[0-9a-f]+\?preview=1$/);
  await expect(host.getByRole("navigation", { name: "Guest preview" })).toContainText("Guest preview");
  await expect(host.getByRole("heading", { level: 1 })).toHaveText(`Preview ${RUN}`);
  await expect(host.locator("#delete")).toBeHidden();
  await expect(host.locator("button.star")).toHaveCount(0);

  await host.getByRole("link", { name: "← Back to event" }).click();
  await expect(host).toHaveURL(eventPage);
});
