import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a thumbnail that fails once is retried and shows the image", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'retry-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Retry ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Retry ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('rt${RUN}-1', ${eventId}, 'Cleo', 'image/jpeg', 1001)`);

  let requests = 0;
  await page.route("**/thumb*", (route) => {
    requests += 1;
    if (requests === 1) return route.abort();
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });

  await page.goto(new URL(link).pathname);
  const img = page.locator("#grid button.open img");
  await expect(img).toHaveClass(/loaded/, { timeout: 15_000 });
  await expect(img).toHaveAttribute("src", /\?r=1$/);
  expect(await img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
