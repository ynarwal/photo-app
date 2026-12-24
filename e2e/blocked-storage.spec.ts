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

function refuseSiteData(): void {
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(window, name, {
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
  }
}

function blockedEvent(): string {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, welcome_note) VALUES ('storage@example.com', 'Blocked', '2027-01-15', '${token}', ${Date.now()}, 'guests_25', 'Hello all')`);
  runSql(`INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) SELECT 'blocked-${token}', id, 'Eli', 'audio/webm', 30, ${Date.now()} FROM events WHERE share_token = '${token}'`);
  return `/e/${token}`;
}

test("the slideshow starts, and its settings work, when the browser refuses to save them", async ({ page }) => {
  await page.addInitScript(refuseSiteData);
  await page.goto(`${blockedEvent()}/slideshow`);
  const names = page.locator("#names");
  await expect(names).toHaveText("Names: on");
  await names.dispatchEvent("click");
  await expect(names).toHaveText("Names: off");
});

test("the welcome note shows, and voice notes play faster, when the browser refuses to save settings", async ({ page }) => {
  await page.addInitScript(refuseSiteData);
  await page.goto(blockedEvent());
  await expect(page.getByText("Hello all")).toBeVisible();
  await page.locator("#guestbook-tab").click();
  const speed = page.locator("#gb-list button.speed");
  for (const next of ["1x", "1.5x", "2x", "1x"]) {
    await expect(speed).toHaveText(next);
    await speed.click();
  }
});
