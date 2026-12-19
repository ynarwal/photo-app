import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test.use({ viewport: { width: 390, height: 800 } });

test("a host's selfie loads the face models on the phone, and one with no face is turned down", async ({ page, context }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'face-test-${RUN}@example.com', ${Date.now() + 3600_000})`);
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const uploads: string[] = [];
  const modelFiles: string[] = [];
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Face test ${RUN}`);
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Create event" }).click();
  await page.waitForURL(/\/host\/events\/\d+/);
  const eventPath = new URL(page.url()).pathname;

  context.on("request", (request) => {
    if (request.method() !== "GET") uploads.push(request.url());
    if (request.url().includes("/face/")) modelFiles.push(request.url());
  });
  await page.goto(`${eventPath}/face-test`);
  await expect(page.getByRole("button", { name: "Take a selfie" })).toBeVisible();
  expect(modelFiles).toEqual([]);

  await page.locator("#selfie").setInputFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#face-status")).toHaveText("No face found. Try again with more light.", { timeout: 60_000 });
  await expect(page.locator("#face-results")).toBeHidden();
  expect(uploads).toEqual([]);
});
