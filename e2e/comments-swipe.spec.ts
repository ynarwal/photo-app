import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("swiping through photos with the comments closed makes no comments request", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'commentswipe-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Comment swipe ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.setViewportSize({ width: 390, height: 710 });
  await page.goto(new URL(link).pathname);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
    { name: "c.png", mimeType: "image/png", buffer: distinct(PNG) },
  ]);
  await expect(page.locator("button.open")).toHaveCount(3);
  // Uploads finish in any order, so take the third photo from the server's order, not the picked one.
  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(3);
  await page.evaluate(async () => {
    const id = (document.querySelectorAll("button.open")[2] as HTMLElement).dataset.id;
    await fetch(`${location.pathname}/photos/${id}/comments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "Hello" }) });
  });
  await page.reload();

  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/comments")) requests.push(req.url());
  });
  await page.locator("button.open").first().click();
  await expect(page.locator("#comments-btn-count")).toHaveText("0");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#comments-btn-count")).toHaveText("1");
  expect(requests).toEqual([]);

  await page.locator("#comments-btn").click();
  await expect(page.locator("#comments p")).toHaveText("CleoHello");
  expect(requests).toHaveLength(1);
});
