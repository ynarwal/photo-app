import { randomBytes } from "node:crypto";
import { joinAs } from "./join";
import { expect, test, type Page, type Route } from "./test";
import { runSql } from "./worker";

function silentMicrophone(): void {
  navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
}

async function openGuestbook(page: Page): Promise<string> {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('voice@example.com', 'Voice', '2027-01-15', '${token}', ${Date.now()}, 'guests_25')`);
  await page.addInitScript(silentMicrophone);
  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  await page.locator("#guestbook-tab").click();
  await page.getByRole("button", { name: "Leave a note" }).click();
  return token;
}

const CLOSED_TOO_SOON = "Couldn’t send your message. Tap “Leave a note” to try again.";

test("a voice message that fails after its sheet was closed is still there to send again", async ({ page }) => {
  await openGuestbook(page);
  const [rerecord, back] = [page.locator("#gb-rerecord"), page.locator("#gb-back")];
  await page.locator("#gb-record").click();
  await page.locator("#gb-stop").click();
  const sending = new Promise<Route>((resolve) => void page.route("**/guestbook/voice?*", resolve));
  await page.locator("#gb-send-voice").click();
  const route = await sending;
  await page.keyboard.press("Escape");
  await expect(page.locator("#gb-sheet")).toBeHidden();
  await page.getByRole("button", { name: "Leave a note" }).click();
  for (const button of [rerecord, back]) await expect(button).toBeDisabled();
  await page.keyboard.press("Escape");
  await route.abort();
  await expect(page.locator("#toast")).toContainText(CLOSED_TOO_SOON);

  await page.unroute("**/guestbook/voice?*");
  await page.getByRole("button", { name: "Leave a note" }).click();
  await expect(page.locator("#gb-review")).toBeVisible();
  for (const button of [rerecord, back]) await expect(button).toBeEnabled();
  await expect(page.locator("#gb-voice-error")).toHaveText("Couldn’t send your voice message. Check your connection and try again.");
  await page.locator("#gb-send-voice").click();
  await expect(page.locator("#gb-sheet")).toBeHidden();
  await expect(page.locator("#gb-list audio")).toHaveCount(1);
  await expect(page.locator("#toast")).toBeHidden();

  await page.getByRole("button", { name: "Leave a note" }).click();
  await expect(page.locator("#gb-note")).toBeFocused();
});

test("a written note that fails after its sheet was closed says so", async ({ page }) => {
  await openGuestbook(page);
  await page.locator("#gb-note").fill("What a day");
  const sending = new Promise<Route>((resolve) => void page.route("**/guestbook", resolve));
  await page.locator("#gb-send-note").click();
  const route = await sending;
  await page.keyboard.press("Escape");
  await route.abort();
  await expect(page.locator("#toast")).toContainText(CLOSED_TOO_SOON);
  await page.unroute("**/guestbook");
  await page.getByRole("button", { name: "Leave a note" }).click();
  await expect(page.locator("#gb-note")).toHaveValue("What a day");
  await expect(page.locator("#gb-error")).toHaveText("Couldn’t send your note. Check your connection and try again.");
});
