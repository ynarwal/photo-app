import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function createEvent(name: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('several-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  return token;
}

function photoFiles(count: number) {
  return Array.from({ length: count }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
}

async function expectAllShared(page: Page, count: number): Promise<void> {
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(count, { timeout: 40_000 });
  await expect(page.locator("#grid .uploading")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(count);
}

test("every photo picked together is shared when the first checks for a known photo never answer", async ({ page }) => {
  test.setTimeout(60_000);
  let checks = 0;
  await page.route("**/photos/known", (route) => {
    checks++;
    if (checks > 2) return route.continue();
  });
  await page.clock.install();
  await page.goto(`/e/${createEvent("Checks")}`);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(photoFiles(6));
  await expect.poll(() => checks).toBe(2);
  await page.clock.fastForward(10_000);
  await expectAllShared(page, 6);
});

test("every photo picked together is shared when the worker that makes the copies goes silent", async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await page.route("**/assets/prepare-worker.*.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "self.onmessage = () => {};" }),
  );
  await page.goto(`/e/${createEvent("Silent")}`);
  await joinAs(page, "Cleo");
  const workerStarted = page.waitForEvent("worker");
  await page.locator("#pick").setInputFiles(photoFiles(4));
  await workerStarted;
  await page.clock.fastForward(3 * 60_000);
  await expectAllShared(page, 4);
});
