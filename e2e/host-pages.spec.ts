import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("each page of the host's event shows only its own part, and a save stays on its page", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'pages-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Pages ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  const eventUrl = page.url();

  const nav = page.getByRole("navigation", { name: "Event pages" });
  const headings = {
    Share: page.getByRole("heading", { name: "Share with guests" }),
    "Guest page": page.getByRole("heading", { name: "Guest page", exact: true }),
    Settings: page.getByRole("heading", { name: "Settings", exact: true }),
    Stats: page.getByRole("heading", { name: "Stats", exact: true }),
  };
  const paths = { Share: "", "Guest page": "/guest-page", Settings: "/settings", Stats: "/stats" };
  for (const name of ["Guest page", "Settings", "Stats", "Share"] as const) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(`${eventUrl}${paths[name]}`);
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    for (const [other, heading] of Object.entries(headings)) {
      if (other === name) await expect(heading).toBeVisible();
      else await expect(heading).toHaveCount(0);
    }
  }
  await expect(page.getByRole("button", { name: "Revoke link" })).toHaveCount(0);

  await page.goto(`${eventUrl}/settings`);
  await expect(page.getByRole("button", { name: "Revoke link" })).toBeVisible();
  await expect(headings.Share).toHaveCount(0);

  const reactions = page.locator('[data-sheet="reactions-sheet"]');
  await reactions.click();
  await page.getByRole("switch", { name: "Comments", exact: true }).uncheck();
  await expect(reactions).toContainText("Likes only");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`${eventUrl}/settings`);

  await page.getByRole("button", { name: /^Name and date/ }).click();
  await page.getByRole("textbox", { name: "Event name" }).fill(`Pages renamed ${RUN}`);
  await page.locator(".details").getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(`${eventUrl}/settings`);
  await expect(page.getByRole("heading", { name: `Pages renamed ${RUN}` })).toBeVisible();
  await expect(headings.Settings).toBeVisible();
  await expect(reactions).toContainText("Likes only");

  await page.goto(`${eventUrl}#stats`);
  await expect(page).toHaveURL(`${eventUrl}/stats`);
  await expect(headings.Stats).toBeVisible();
});
