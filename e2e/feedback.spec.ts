import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { drag } from "./viewer-gestures";
import { runSql } from "./worker";

const RUN = randomBytes(4).toString("hex");

test.use({ viewport: { width: 360, height: 740 } });

test("the crowd gathers while someone writes, and their note becomes the camera's lens", async ({ page }) => {
  await page.goto("/feedback");
  await expect(page.getByRole("heading", { name: "Everyone’s listening", level: 1 })).toBeVisible();
  await expect(page.locator("#crowd > g")).toHaveCount(29);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("radio", { name: "A problem" }).check();
  const message = page.getByLabel("It let me down when");
  await message.fill(`the car park had no signal ${RUN}, so nothing I added ever turned up at the party and nobody saw it.`);
  await page.getByLabel(/Your email/).fill("ann@");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.locator("#form-error")).toHaveText("That email address doesn’t look right. Fix it, or leave it empty.");
  await expect(message).toHaveValue(new RegExp(RUN));

  await page.getByLabel(/Your email/).fill("");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByRole("heading", { name: "Got it. You’re in the picture." })).toBeFocused();
  await expect(page.locator("blockquote")).toContainText(RUN);
  await expect(page.locator("#crowd > g")).toHaveCount(0);
  await expect(page.locator(".camera .lens")).toBeVisible();

  await page.getByLabel("What phone or computer were you using?").fill("An old Samsung");
  await page.getByRole("button", { name: "Add this to my note" }).click();
  await expect(page.getByRole("heading", { name: "That helps. Thank you." })).toBeVisible();
  expect(runSql(`SELECT answer FROM feedback_notes WHERE message LIKE '%${RUN}%'`)).toContain("An old Samsung");
});

test("a swipe up that starts on the card scrolls the page", async ({ page }) => {
  await page.goto("/feedback");
  const card = (await page.locator("#note").boundingBox())!;
  await drag(page, { x: card.x + card.width / 2, y: card.y + 100 }, { x: 0, y: -240 });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
});

test("keeps someone's words when the connection drops", async ({ page }) => {
  await page.goto("/feedback");
  await page.getByLabel("I wish it could").fill("work underground");
  await page.route("**/feedback", (route) => route.abort());
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.locator("#form-error")).toContainText("That didn’t send.");
  await expect(page.getByLabel("I wish it could")).toHaveValue("work underground");
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("still sends a note", async ({ page }) => {
    await page.goto("/feedback");
    await page.getByLabel("I wish it could").fill("sing");
    await page.getByRole("button", { name: "Send feedback" }).click();
    await expect(page.getByRole("heading", { name: "Got it. You’re in the picture." })).toBeVisible();
  });
});
