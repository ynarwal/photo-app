import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a finger landing on a tile starts loading its display copy before the click", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('touch-${RUN}@example.com', 'Touch ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  const found = JSON.parse(runSql(`SELECT id FROM events WHERE name = 'Touch ${RUN}'`));
  const eventId = found[0].results[0].id as number;
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('tp${RUN}-1', ${eventId}, 'Cleo', 'image/jpeg', 1001)`);

  let displayRequests = 0;
  await page.route("**/photos/*/display*", (route) => {
    displayRequests += 1;
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  await page.route("**/thumb*", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));

  await page.goto(`/e/${token}`);
  const tile = page.locator("#grid button.open");
  await expect(tile).toHaveCount(1);
  expect(displayRequests).toBe(0);

  await tile.dispatchEvent("pointerdown");
  await expect.poll(() => displayRequests).toBeGreaterThan(0);
  await expect(page.locator("#viewer")).not.toHaveAttribute("open", "");
});
