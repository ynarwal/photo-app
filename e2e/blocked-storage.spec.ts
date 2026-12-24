import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function refuseStorage(): void {
  IDBFactory.prototype.open = () => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  };
}

function leaveStorageHanging(): void {
  IDBFactory.prototype.open = () => new Proxy(IDBOpenDBRequest.prototype, { set: () => true });
}

for (const [answer, breakStorage] of [["is refused", refuseStorage], ["never answers", leaveStorageHanging]] as const) {
  test(`photos are still sent when the phone's storage ${answer}`, async ({ page }) => {
    const token = randomBytes(16).toString("hex");
    runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('storage@example.com', 'Storage', '2027-01-15', '${token}', ${Date.now()})`);
    await page.addInitScript(breakStorage);
    await page.goto(`/e/${token}`);
    await joinAs(page, "Cleo");
    await page.locator("#pick").setInputFiles([
      { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
      { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
    ]);
    await expect(page.locator("#grid button.open")).toHaveCount(2, { timeout: 15_000 });
    await expect(page.locator("#status")).toHaveText("All 2 uploaded");
  });
}
