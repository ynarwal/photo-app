import { randomBytes } from "node:crypto";
import { addPhotos, createEvent } from "./photo-journey";
import { expect, test } from "./test";
import { BASE_URL, HTTP_SERVER, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const MB = 1024 * 1024;

function eventWithSizes(label: string, sizes: number[]): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('size-${label}-${RUN}@example.com', 'Size ${label} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  const found = JSON.parse(runSql(`SELECT id FROM events WHERE share_token = '${token}'`));
  const eventId = found[0].results[0].id as number;
  sizes.forEach((bytes, i) => {
    runSql(
      `INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes) VALUES ('sz${label}${RUN}-${i}', ${eventId}, 'Cleo', 'image/jpeg', ${1000 + i}, ${bytes})`,
    );
  });
  return `/e/${token}`;
}

test("Download all says how many photos and how big, and suggests wifi for a big zip", async ({ page }) => {
  await page.context().addCookies([{ name: "guest_name", value: "Cleo", url: BASE_URL }]);

  await page.goto(eventWithSizes("big", [400 * MB, 400 * MB]));
  await page.locator("#download-all").click();
  const sheet = page.locator("#download-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("#download-summary")).toHaveText("2 photos, about 800 MB");
  await expect(sheet.locator("#download-wifi")).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Download" })).toHaveAttribute("href", /\/photos\.zip$/);

  await page.goto(eventWithSizes("small", [2 * MB, 3 * MB]));
  await page.locator("#download-all").click();
  await expect(page.locator("#download-summary")).toHaveText("2 photos, about 5 MB");
  await expect(page.locator("#download-wifi")).toBeHidden();
});

test("Download all counts the photos there are now, not those there were when the page opened", async ({ page }) => {
  await page.context().addCookies([{ name: "guest_name", value: "Cleo", url: BASE_URL }]);
  const path = eventWithSizes("now", [2 * MB, 3 * MB]);
  await page.goto(path);
  runSql(
    `INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes) SELECT 'sznow${RUN}-late', id, 'Ana', 'image/jpeg', 2000, ${800 * MB} FROM events WHERE share_token = '${path.slice("/e/".length)}'`,
  );
  await page.locator("#download-all").click();
  await expect(page.locator("#download-summary")).toHaveText("3 photos, about 805 MB");
  await expect(page.locator("#download-wifi")).toBeVisible();
});

test("a zip arrives with its size, so the browser can show how much is left", async ({ page, request }) => {
  const path = createEvent(HTTP_SERVER);
  await addPhotos(page, path);
  const zip = await request.get(`${path}/photos.zip`);
  expect(zip.headers()["content-length"]).toBe(String((await zip.body()).length));
});

test("Download all tells only an iPhone that the zip goes to Files and how to save to Photos", async ({ page }) => {
  await page.addInitScript(() => {
    const isIphone = new URL(location.href).searchParams.has("iphone");
    Object.defineProperty(navigator, "canShare", { value: () => true });
    if (isIphone) Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) Safari/604.1" });
  });
  await page.context().addCookies([{ name: "guest_name", value: "Cleo", url: BASE_URL }]);
  const path = eventWithSizes("hint", [2 * MB]);
  const hint = page.locator("#download-zip");

  await page.goto(`${path}?iphone`);
  await page.locator("#download-all").click();
  await expect(hint).toHaveText("You get one zip file, in the Files app. To save to Photos instead, tap Select, pick up to 10 photos and tap Share.");
  await expect(page.locator("#download-start")).toBeInViewport({ ratio: 1 });

  await page.goto(path);
  await page.locator("#download-all").click();
  await expect(page.locator("#download-start")).toBeVisible();
  await expect(hint).toBeHidden();
});
