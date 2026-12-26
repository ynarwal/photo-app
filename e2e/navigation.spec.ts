import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("the host moves between the list, event settings and the event", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'nav-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host");
  await expect(page.getByRole("heading", { name: "Your events" })).toBeVisible();
  await expect(page.getByText("No events yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Create an event" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New event" })).toHaveCount(0);
  await page.getByRole("link", { name: "Create an event" }).click();
  await expect(page.locator("#new-sheet")).toBeVisible();
  await page.getByLabel("Event name").fill(`Nav ${RUN}`);
  await page.getByLabel("Date").fill(TODAY);
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByRole("button", { name: "Edit event" }).click();
  await page.getByRole("button", { name: "More settings" }).click();
  await page.getByRole("link", { name: "Share, print and stats" }).click();
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  const eventUrl = page.url();
  await page.getByRole("link", { name: "Your events" }).click();
  await expect(page).toHaveURL(/\/host$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto("/host/new");
  await page.getByRole("link", { name: "Your events" }).click();
  await expect(page).toHaveURL(/\/host$/);

  await page.goto(eventUrl);
  const jumpRow = page.getByRole("navigation", { name: "Event pages" });
  await jumpRow.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(`${eventUrl}/settings`);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeInViewport();
  await expect(jumpRow.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Share with guests" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Stats", exact: true })).toBeHidden();
  await jumpRow.getByRole("link", { name: "Share" }).click();
  await expect(page).toHaveURL(eventUrl);
  await expect(jumpRow.getByRole("link", { name: "Share" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeHidden();
  await page.getByRole("link", { name: "Print kit" }).click();
  await page.getByRole("link", { name: `Nav ${RUN}` }).click();
  await expect(page).toHaveURL(eventUrl);

  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(new URL(link).pathname);
  await expect(guestPage.getByRole("button", { name: "Edit event" })).toHaveCount(0);

  await guestPage.goto(eventUrl);
  await expect(guestPage.getByRole("heading", { name: "Only the host can open this page" })).toBeVisible();
  await guestPage.getByRole("link", { name: "Sign in" }).click();
  await expect(guestPage.getByText("Sign in to open your event.")).toBeVisible();
});
