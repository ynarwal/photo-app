import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql, TODAY } from "./worker";
import { chooseFromMore } from "./viewer-more";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host sets the cover from the viewer and guests see it", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'cover-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Cover party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("#cover-open")).toHaveCount(0);

  await host.goto(path);
  await host.locator("#grid button.open").first().click();
  await chooseFromMore(host, "Use as cover");
  await expect(host.getByText("Cover photo set")).toBeVisible();

  await page.reload();
  await expect(page.locator(".event-cover")).toHaveCount(0);
  const view = page.getByRole("dialog", { name: "Cover photo" });
  const opener = page.getByRole("button", { name: "Open the cover photo" });
  await opener.click();
  await expect(view.getByRole("img", { name: "Cover photo" })).toHaveAttribute("src", /\/display$/);
  await expect.poll(() => view.getByRole("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await view.getByRole("button", { name: "Close" }).click();
  await expect(view).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await page.keyboard.press("Escape");
  await expect(view).toBeHidden();
});
