import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const NOTE = "This event saves where your photos were taken, if your phone shares it.";
const SYDNEY = { latitude: -33.8568, longitude: 151.2153 };
const NOWHERE = { latitude: null, longitude: null };

// An APP1 segment holding only a GPS block: 33° 51' 24.48" S, 151° 12' 55.08" E.
const EXIF_SYDNEY = Buffer.from(
  "ffe1" + "0088" + "457869660000" + "4d4d002a00000008" + "0001" + "8825" + "0004" + "00000001" + "0000001a" + "00000000" +
    "0004" +
    "0001" + "0002" + "00000002" + "53000000" +
    "0002" + "0005" + "00000003" + "00000050" +
    "0003" + "0002" + "00000002" + "45000000" +
    "0004" + "0005" + "00000003" + "00000068" +
    "00000000" +
    "0000002100000001" + "0000003300000001" + "0000099000000064" +
    "0000009700000001" + "0000000c00000001" + "0000158400000064",
  "hex",
);

type TripEvent = { id: number; path: string };

function createEvent(savesLocations: boolean): TripEvent {
  const token = randomBytes(16).toString("hex");
  const inserted = runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, photo_map) VALUES ('trip-${RUN}@example.com', 'Trip ${RUN}', '2027-01-15', '${token}', ${Date.now()}, 'guests_25', ${savesLocations ? 1 : 0}) RETURNING id`,
  );
  return { id: JSON.parse(inserted)[0].results[0].id, path: `/e/${token}` };
}

async function openHostPage(browser: Browser, event: TripEvent): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'trip-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto(`/host/events/${event.id}`);
  await goToHostPage(host, "Guest page");
  return host;
}

async function closeSheet(host: Page) {
  await host.keyboard.press("Escape");
  await expect(host.locator("#photo-map-sheet")).toBeHidden();
}

async function setSaving(host: Page, isOn: boolean) {
  const row = host.getByRole("button", { name: /^Save photo locations/ });
  await row.click();
  await host.getByRole("switch", { name: "Save photo locations" }).setChecked(isOn);
  await expect(row).toContainText(isOn ? "On" : "Off");
  await closeSheet(host);
}

async function photoFromSydney(page: Page) {
  const plain = Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 30;
      canvas.getContext("2d")!.fillRect(0, 0, 40, 30);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/jpeg"));
      return [...new Uint8Array(await blob.arrayBuffer())];
    }),
  );
  const tagged = Buffer.concat([plain.subarray(0, 2), EXIF_SYDNEY, plain.subarray(2)]);
  return { name: "harbour.jpg", mimeType: "image/jpeg", buffer: distinct(tagged) };
}

function savedLocations(event: TripEvent): unknown {
  return JSON.parse(runSql(`SELECT latitude, longitude FROM photos WHERE event_id = ${event.id} ORDER BY created_at`))[0].results;
}

// Picks a photo whose upload fails, so it waits on the phone and goes up after the next reload.
async function pickAndHold(page: Page) {
  await page.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  const tried = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/photos"));
  await page.locator("#pick").setInputFiles([await photoFromSydney(page)]);
  await tried;
  await expect(page.locator("#grid .uploading")).toHaveCount(1);
}

test("a photo's location is saved only while the host has it turned on, and guests are told", async ({ browser, page }) => {
  const event = createEvent(false);
  const host = await openHostPage(browser, event);
  await setSaving(host, true);

  await page.goto(event.path);
  await expect(page.getByText(NOTE)).toBeVisible();
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles([await photoFromSydney(page)]);
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  expect(savedLocations(event)).toEqual([SYDNEY]);

  await host.reload();
  await goToHostPage(host, "Guest page");
  await host.getByRole("button", { name: /^Save photo locations/ }).click();
  await expect(host.getByText("1 of 1 photo has a location.")).toBeVisible();
  await closeSheet(host);
  await setSaving(host, false);

  await page.reload();
  await expect(page.locator("#grid button.open")).toHaveCount(1);
  await expect(page.getByText(NOTE)).toHaveCount(0);
  await page.locator("#pick").setInputFiles([await photoFromSydney(page)]);
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  expect(savedLocations(event)).toEqual([SYDNEY, NOWHERE]);
});

test("a photo that uploads after a reload keeps its location if the guest was told when they picked it", async ({ page }) => {
  const event = createEvent(true);
  await page.goto(event.path);
  await joinAs(page, "Cleo");
  await pickAndHold(page);

  await page.unroute("**/photos");
  await page.reload();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  expect(savedLocations(event)).toEqual([SYDNEY]);
});

test("a photo picked before the host turned it on uploads without its location", async ({ page }) => {
  const event = createEvent(false);
  await page.goto(event.path);
  await joinAs(page, "Cleo");
  await pickAndHold(page);

  runSql(`UPDATE events SET photo_map = 1 WHERE id = ${event.id}`);
  await page.unroute("**/photos");
  await page.reload();
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.locator("#grid button.open")).toHaveCount(1, { timeout: 15_000 });
  expect(savedLocations(event)).toEqual([NOWHERE]);
});
