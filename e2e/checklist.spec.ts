import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { goToHostPage } from "./host-pages";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("a new event shows the checklist and adding a note ticks it", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'checklist-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Check ${RUN}`);
  await host.getByLabel("Date").fill("2099-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  const checklist = host.locator("#checklist");
  await expect(checklist).toContainText("Add a welcome note");
  await expect(checklist.locator('[data-item="note"]')).toHaveAttribute("data-done", "0");

  await goToHostPage(host, "Guest page");
  await host.getByRole("button", { name: /^Welcome note/ }).click();
  await host.getByRole("textbox", { name: /Welcome note/ }).fill("Glad you came!");
  await host.locator("#welcome-sheet").getByRole("button", { name: "Save" }).click();
  await expect(host.locator('[data-sheet="welcome-sheet"] .value')).toHaveText("Added");
  await host.keyboard.press("Escape");
  await expect(host.locator("#welcome-sheet")).toBeHidden();

  await goToHostPage(host, "Share");
  await expect(checklist.locator('[data-item="note"]')).toHaveAttribute("data-done", "1");
  await checklist.getByRole("button", { name: "Print the kit" }).click();
  await expect(checklist.locator('[data-item="kit"]')).toHaveAttribute("data-done", "1");
});
