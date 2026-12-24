import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

// Safari forgets a name the page saved after 7 days, but the phone can keep the photos longer.
async function comeBackWithoutAName(page: Page): Promise<{ refusals: number[] }> {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('kept@example.com', 'Kept', '2027-01-15', '${token}', ${Date.now()})`);
  const isUpload = `**/e/${token}/photos`;
  await page.route(isUpload, (route) => route.abort());
  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator('#grid .uploading[data-state="retrying"]')).toHaveCount(2);
  await page.unroute(isUpload);
  await page.context().clearCookies({ name: "guest_name" });
  const refusals: number[] = [];
  page.on("response", (response) => {
    if (response.request().method() === "POST" && response.status() === 403) refusals.push(response.status());
  });
  await page.reload();
  return { refusals };
}

test("photos kept on the phone go up once the guest gives their name again", async ({ page }) => {
  const { refusals } = await comeBackWithoutAName(page);
  const sheet = page.getByRole("dialog", { name: "Your photos are waiting. What’s your name?" });
  await expect(sheet.getByLabel("Your name")).toHaveValue("Cleo");
  await sheet.getByRole("button", { name: "Upload" }).click();
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  await expect(page.locator("#grid button.open").first()).toHaveAttribute("data-name", "Cleo");
  await expect(page.locator("#status")).toHaveText("All 2 uploaded");
  expect(refusals).toEqual([]);
});

test("a guest who closes the name sheet is asked again when they retry", async ({ page }) => {
  await comeBackWithoutAName(page);
  const sheet = page.locator("#name-sheet");
  await page.locator("#name-close").click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#status")).toContainText("2 didn’t upload, tap to retry");
  await page.locator("#grid .uploading button.local").first().click();
  await expect(page.locator("#unsent-reason")).toHaveText("Didn’t upload. Enter your name first.");
  await page.locator("#unsent-retry").click();
  await expect(sheet).toBeVisible();
  await page.locator("#name-close").click();
  await expect(sheet).toBeHidden();
  await page.locator("#status button").click();
  await sheet.getByRole("button", { name: "Upload" }).click();
  await expect(page.locator("#grid button.open")).toHaveCount(2);
});
