import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type BrowserContext, type Page } from "./test";
import { joinAs } from "./join";
import { ANA, BEN, drawFace } from "./drawn-faces";
import { standInFaceWorker } from "./face-stand-in";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const SHEET_WORDS = "Take a selfie to find your photos. Your phone does the matching. Your selfie isn’t uploaded or shared.";

test.use({ viewport: { width: 390, height: 800 } });

function makeEvent(name: string, faces: boolean): { id: number; path: string } {
  const token = randomBytes(16).toString("hex");
  const out = runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled) VALUES ('pim-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()}, ${faces ? 1 : 0}) RETURNING id`,
  );
  return { id: JSON.parse(out)[0].results[0].id, path: `/e/${token}` };
}

// Reading the database takes a lock that can make the app's own write fail, so wait for the app to save the choice first.
async function optinSaved(page: Page, act: () => Promise<void>): Promise<void> {
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/faces") && response.request().method() === "POST");
  await act();
  expect((await saved).status()).toBe(204);
}

function optins(eventId: number): number {
  return JSON.parse(runSql(`SELECT COUNT(*) AS n FROM face_optins WHERE event_id = ${eventId}`))[0].results[0].n;
}

async function addPhotos(page: Page, count: number): Promise<string[]> {
  const before = await page.locator("#grid button.open").count();
  const files = Array.from({ length: count }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(before + count);
  return page.locator("#grid button.open").evaluateAll((buttons) => buttons.map((b) => (b as HTMLElement).dataset.id!));
}

async function takeSelfie(page: Page, buffer: Buffer): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#selfie-sheet").getByRole("button", { name: "Take a selfie" }).click();
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer });
}

type Kept = { keys: string[]; faces: number[]; checked: string[]; found: string[] };

// What this phone keeps for the event, or null when it keeps nothing. Reads without creating the database.
function keptOnPhone(page: Page, eventId: number): Promise<Kept | null> {
  return page.evaluate(async (name) => {
    const names = (await indexedDB.databases()).map((db) => db.name);
    if (!names.includes(name)) return null;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains("check")) return null;
      const value = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const request = db.transaction("check").objectStore("check").get("check");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!value) return null;
      return { keys: Object.keys(value).sort(), faces: (value.faces as Float32Array[]).map((face) => face.length), checked: [...(value.checked as string[])].sort(), found: value.found as string[] };
    } finally {
      db.close();
    }
  }, `photos-im-in-${eventId}`);
}

// Holds the face worker's fetch of these photos' thumbnails until open() is called. The grid's own images pass.
async function holdChecks(context: BrowserContext, ids: readonly string[]): Promise<{ open(): void }> {
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  await context.route(/\/photos\/[0-9a-f-]+\/thumb$/, async (route) => {
    const request = route.request();
    const isHeld = request.resourceType() === "fetch" && ids.some((id) => request.url().includes(`/photos/${id}/thumb`));
    if (isHeld) await gate;
    await route.fallback().catch(() => {});
  });
  return { open };
}

function thumbsChecked(context: BrowserContext): string[] {
  const asked: string[] = [];
  context.on("request", (request) => {
    const match = request.url().match(/\/photos\/([0-9a-f-]+)\/thumb$/);
    if (match && request.resourceType() === "fetch") asked.push(match[1]!);
  });
  return asked;
}

test("a new guest gets the tab as soon as they give their name, without a reload, and it finds their photos", async ({ page, context }) => {
  const event = makeEvent("At once", true);
  await page.goto(event.path);
  await expect(page.locator("#found-tab")).toHaveCount(0);
  await page.evaluate(() => document.body.setAttribute("data-same-page", ""));
  await joinAs(page, "Dee");
  const [, mine] = await addPhotos(page, 2);
  await standInFaceWorker(context, [mine!]);

  const tab = page.getByRole("button", { name: "Photos I’m in" });
  await expect(tab).toBeVisible();
  await expect(page.locator('#tabs .tab[data-album="mine"] + #found-tab')).toHaveCount(1);
  await tab.click();
  const sheet = page.locator("#selfie-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await page.waitForFunction(() => !history.state?.sheet);

  await page.locator("#found-begin").click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 2");
  await expect(page.locator("#found-grid button.open")).toHaveAttribute("data-id", mine!);
  await expect(page.locator("body")).toHaveAttribute("data-same-page", "");
});

test("closing the page partway loses nothing: found photos show straight away, only unchecked photos are checked, and turning it off leaves nothing on the phone", async ({ page, context }) => {
  const event = makeEvent("Resume", true);
  await page.goto(event.path);
  await joinAs(page, "Dee");
  const [p4, p3, p2, p1] = await addPhotos(page, 4);
  await standInFaceWorker(context, [p4!, p1!]);
  const held = await holdChecks(context, [p2!, p1!]);
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 4");
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  await expect.poll(() => keptOnPhone(page, event.id)).toEqual({ keys: ["checked", "faces", "found"], faces: [2], checked: [p3, p4].sort(), found: [p4] });

  const asked = thumbsChecked(context);
  await page.reload();
  await expect(page.locator("#found-grid button.open")).toHaveAttribute("data-id", p4!);
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 4");
  await expect(page.locator("#selfie-sheet")).toBeHidden();

  held.open();
  await expect(page.locator("#found-progress")).toHaveText("Checked 4 of 4");
  await expect(page.locator("#found-grid button.open")).toHaveCount(2);
  expect(await page.locator("#found-grid button.open").evaluateAll((buttons) => buttons.map((b) => (b as HTMLElement).dataset.id))).toEqual([p4, p1]);
  expect([...asked].sort()).toEqual([p1, p2].sort());
  await expect.poll(() => keptOnPhone(page, event.id)).toEqual({ keys: ["checked", "faces", "found"], faces: [2], checked: [p1, p2, p3, p4].sort(), found: [p4, p1] });

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.locator("#found-results")).toBeHidden();
  await expect.poll(() => keptOnPhone(page, event.id)).toBeNull();
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name))).not.toContain(`photos-im-in-${event.id}`);
});

test("a second selfie finds a photo the first one missed, rechecks only photos not found yet, and a new selfie replaces both", async ({ page, context }) => {
  const event = makeEvent("Glasses", true);
  await page.goto(event.path);
  await joinAs(page, "Gil");
  const [p4, p3, p2, p1] = await addPhotos(page, 4);
  await standInFaceWorker(context, [p3!], [p1!]);
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  const addAnother = page.getByRole("button", { name: "Add another selfie" });
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Checked 4 of 4");
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  await expect(page.getByText("Wear glasses some of the time?")).toBeVisible();
  await expect(addAnother).toBeVisible();

  const asked = thumbsChecked(context);
  await addAnother.click();
  await takeSelfie(page, distinct(PNG));
  await expect(page.locator("#selfie-sheet")).toBeHidden();
  await expect.poll(() => keptOnPhone(page, event.id)).toEqual({ keys: ["checked", "faces", "found"], faces: [2, 2], checked: [p1, p2, p3, p4].sort(), found: [p3, p1] });
  await expect(page.locator("#found-progress")).toHaveText("Checked 4 of 4");
  expect(await page.locator("#found-grid button.open").evaluateAll((buttons) => buttons.map((b) => (b as HTMLElement).dataset.id))).toEqual([p3, p1]);
  expect([...asked].sort()).toEqual([p1, p2, p4].sort());
  await expect(addAnother).toBeHidden();

  await page.reload();
  await expect(page.locator("#found-grid button.open")).toHaveCount(2);
  await expect(addAnother).toBeHidden();

  await page.getByRole("button", { name: "Take a new selfie" }).click();
  await takeSelfie(page, PNG);
  await expect.poll(() => keptOnPhone(page, event.id)).toEqual({ keys: ["checked", "faces", "found"], faces: [2], checked: [p1, p2, p3, p4].sort(), found: [p3] });
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  await expect(addAnother).toBeVisible();

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect.poll(() => keptOnPhone(page, event.id)).toBeNull();
});

test("coming back later checks only new photos, deleted ones drop out, and the host turning it off deletes it all on the next visit", async ({ page, context }) => {
  const event = makeEvent("Later", true);
  await page.goto(event.path);
  await joinAs(page, "Eve");
  const [p2, p1] = await addPhotos(page, 2);
  await standInFaceWorker(context, [p2!, p1!]);
  await page.reload();
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 2");
  await expect.poll(async () => (await keptOnPhone(page, event.id))?.checked.length).toBe(2);

  await page.getByRole("button", { name: "All photos" }).click();
  const [p3] = await addPhotos(page, 1);
  runSql(`DELETE FROM photos WHERE id = '${p1}'`);
  await standInFaceWorker(context, [p3!]);
  const asked = thumbsChecked(context);
  await page.reload();
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 2");
  await expect(page.locator("#found-grid button.open")).toHaveCount(2);
  expect(await page.locator("#found-grid button.open").evaluateAll((buttons) => buttons.map((b) => (b as HTMLElement).dataset.id))).toEqual([p3, p2]);
  expect(asked).toEqual([p3]);
  await expect.poll(async () => (await keptOnPhone(page, event.id))?.found).toEqual([p3, p2]);

  runSql(`UPDATE events SET faces_enabled = 0 WHERE id = ${event.id}`);
  await page.reload();
  await expect(page.getByRole("button", { name: "Photos I’m in" })).toHaveCount(0);
  await expect.poll(() => keptOnPhone(page, event.id)).toBeNull();
});

test("with the feature off, the event page has no Photos I'm in tab", async ({ page }) => {
  const event = makeEvent("Off", false);
  await page.goto(event.path);
  await joinAs(page, "Ivy");
  await addPhotos(page, 1);
  await page.reload();
  await expect(page.getByRole("button", { name: "Mine" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Photos I’m in" })).toHaveCount(0);
});

test("the host sees the Photos I'm in tab on their event page too", async ({ page, context }) => {
  const event = makeEvent("Host tab", true);
  const session = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(session).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'pim-${RUN}@example.com', ${Date.now() + 3600_000})`);
  await context.addCookies([{ name: "session", value: session, url: BASE_URL }]);

  await page.goto(event.path);
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await expect(page.locator("#selfie-sheet").getByText(SHEET_WORDS)).toBeVisible();
});

test("the selfie sheet's close button closes it, and the tab can open it again", async ({ page }) => {
  const event = makeEvent("Close button", true);
  await page.goto(event.path);
  await joinAs(page, "Ada");
  await page.reload();
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  const sheet = page.locator("#selfie-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await page.locator("#found").getByRole("button", { name: "Take a selfie" }).click();
  await expect(sheet).toBeVisible();
});

test("the sheet comes first, no model loads before the selfie, and a selfie with no face is turned down without leaving the phone", async ({ page, context }) => {
  const event = makeEvent("Real models", true);
  await page.goto(event.path);
  await joinAs(page, "Ada");
  await addPhotos(page, 1);
  await page.reload();

  const modelFiles: string[] = [];
  const sent: { url: string; body: Buffer | null }[] = [];
  context.on("request", (request) => {
    if (request.url().includes("/face/")) modelFiles.push(request.url());
    if (request.method() !== "GET") sent.push({ url: request.url(), body: request.postDataBuffer() });
  });

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  const sheet = page.locator("#selfie-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(SHEET_WORDS)).toBeVisible();
  await expect(sheet.getByText("about 15 MB")).toBeVisible();
  expect(modelFiles).toEqual([]);

  await takeSelfie(page, PNG);
  await expect(page.locator("#selfie-status")).toHaveText("No face found. Try again with more light.", { timeout: 60_000 });
  await expect(sheet).toBeVisible();
  expect(modelFiles.length).toBeGreaterThan(0);
  expect(optins(event.id)).toBe(1);

  expect(sent.map((request) => new URL(request.url).pathname)).toEqual([`${event.path}/faces`]);
  expect(sent[0]!.body?.toString()).toBe('{"optin":true}');
});

test("the real models find the photo of the person in the selfie and leave out someone else's, and the selfie never leaves the phone", async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const event = makeEvent("Drawn faces", true);
  const anaPhoto = await drawFace(browser, ANA, { size: 480, background: "#506070", shiftX: 0 });
  const benPhoto = await drawFace(browser, BEN, { size: 480, background: "#c0b080", shiftX: 0 });
  const anaSelfie = await drawFace(browser, ANA, { size: 360, background: "#e0d0b0", shiftX: -30 });
  await page.goto(event.path);
  await joinAs(page, "Ana");
  await page.locator("#pick").setInputFiles({ name: "ana.png", mimeType: "image/png", buffer: anaPhoto });
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);
  const anaId = await page.locator("#grid button.open").getAttribute("data-id");
  await page.locator("#pick").setInputFiles({ name: "ben.png", mimeType: "image/png", buffer: benPhoto });
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(2);
  await page.reload();

  const modelFiles: string[] = [];
  const sent: { url: string; body: Buffer | null }[] = [];
  context.on("request", (request) => {
    if (request.url().includes("/face/")) modelFiles.push(request.url());
    if (request.method() !== "GET") sent.push({ url: request.url(), body: request.postDataBuffer() });
  });

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await expect(page.locator("#selfie-sheet")).toBeVisible();
  expect(modelFiles).toEqual([]);
  await takeSelfie(page, anaSelfie);
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 2", { timeout: 90_000 });
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  await expect(page.locator("#found-grid button.open")).toHaveAttribute("data-id", anaId!);
  expect(modelFiles.length).toBeGreaterThan(0);

  expect(sent.map((request) => new URL(request.url).pathname)).toEqual([`${event.path}/faces`]);
  expect(sent[0]!.body?.toString()).toBe('{"optin":true}');

  await optinSaved(page, () => page.getByRole("button", { name: "Turn off" }).click());
  await expect(page.locator("#found-grid figure")).toHaveCount(0);
  expect(optins(event.id)).toBe(0);
});

test("found photos show in the tab as they're checked, and turning it off empties the tab and the opt-in", async ({ page, context }) => {
  const event = makeEvent("Found", true);
  await page.goto(event.path);
  await joinAs(page, "Bo");
  const [newest, , oldest] = await addPhotos(page, 3);
  await standInFaceWorker(context, [oldest!, newest!]);
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#selfie-sheet")).toBeHidden();
  await expect(page.locator("#found-progress")).toHaveText("Checked 3 of 3");
  await expect(page.locator("#found-grid button.open")).toHaveCount(2);
  expect(await page.locator("#found-grid button.open").evaluateAll((buttons) => buttons.map((b) => (b as HTMLElement).dataset.id))).toEqual([newest, oldest]);
  await expect(page.locator("#roll")).toBeHidden();
  await expect(page.getByText("Your phone can miss a photo you’re in, or show one you’re not.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take a new selfie" })).toBeVisible();
  expect(optins(event.id)).toBe(1);

  await optinSaved(page, () => page.getByRole("button", { name: "Turn off" }).click());
  await expect(page.locator("#found-grid figure")).toHaveCount(0);
  await expect(page.locator("#found-results")).toBeHidden();
  expect(optins(event.id)).toBe(0);

  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(3);
});

test("says so when turning it off can't be saved, and keeps the tab until it is", async ({ page, context }) => {
  const event = makeEvent("Not saved", true);
  await page.goto(event.path);
  await joinAs(page, "Bo");
  const [photo] = await addPhotos(page, 1);
  await standInFaceWorker(context, [photo!]);
  await page.reload();
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Checked 1 of 1");

  await page.route(`**${event.path}/faces`, (route) => route.fulfill({ status: 500, body: "no" }));
  const turnOff = page.getByRole("button", { name: "Turn off" });
  await turnOff.click();
  await expect(page.locator("#toast")).toHaveText("Couldn’t save your choice. Check your signal and try again.");
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  expect(optins(event.id)).toBe(1);

  await page.unroute(`**${event.path}/faces`);
  await optinSaved(page, () => turnOff.click());
  await expect(page.locator("#found-results")).toBeHidden();
  await expect(page.locator("#toast")).toBeHidden();
  expect(optins(event.id)).toBe(0);
});

async function downloadFound(page: Page): Promise<Buffer> {
  const started = page.waitForEvent("download");
  await page.locator("#found-download button").click();
  const download = await started;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  return readFile((await download.path())!);
}

test("the download button saves the photos found so far while the check runs, then all of them", async ({ page, context }) => {
  const event = makeEvent("Keep", true);
  await page.goto(event.path);
  await joinAs(page, "Cy");
  const [p4, p3, p2, p1] = await addPhotos(page, 4);
  await standInFaceWorker(context, [p4!, p2!, p1!]);
  const held = await holdChecks(context, [p1!]);
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await expect(page.locator("#found-download")).toBeHidden();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-grid button.open")).toHaveCount(2);
  const soFar = page.getByRole("button", { name: "Download 2 found so far" });
  await expect(soFar).toBeVisible();
  const partial = await downloadFound(page);
  for (const id of [p4!, p2!]) expect(partial.includes(id.slice(0, 8))).toBe(true);
  for (const id of [p3!, p1!]) expect(partial.includes(id.slice(0, 8))).toBe(false);

  held.open();
  await expect(page.locator("#found-progress")).toHaveText("Checked 4 of 4");
  await expect(page.getByRole("button", { name: "Download all 3" })).toBeVisible();
  const all = await downloadFound(page);
  for (const id of [p4!, p2!, p1!]) expect(all.includes(id.slice(0, 8))).toBe(true);
  expect(all.includes(p3!.slice(0, 8))).toBe(false);

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.locator("#found-download")).toBeHidden();
});

test("a check that finds nothing says so, and the Your name switch turns it off too", async ({ page, context }) => {
  const event = makeEvent("Nothing", true);
  await page.goto(event.path);
  await joinAs(page, "Cy");
  await addPhotos(page, 2);
  await standInFaceWorker(context, []);
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 2");
  await expect(page.getByText("None of the photos look like you.")).toBeVisible();

  await page.locator("#me").click();
  const optinSwitch = page.getByRole("switch", { name: /Find photos I’m in/ });
  await expect(optinSwitch).toBeChecked();
  await optinSaved(page, () => optinSwitch.uncheck());
  expect(optins(event.id)).toBe(0);
  await expect(page.locator("#found-results")).toBeHidden();
});

test("photos that didn't load are never called a non-match, and the next tap checks them", async ({ page, context }) => {
  const event = makeEvent("Signal", true);
  await page.goto(event.path);
  await joinAs(page, "Ivy");
  const [p2, p1] = await addPhotos(page, 2);
  await standInFaceWorker(context, [p2!]);
  let isOffline = true;
  await context.route(/\/photos\/[0-9a-f-]+\/thumb$/, async (route) => {
    const isLost = isOffline && route.request().resourceType() === "fetch" && route.request().url().includes(p2!);
    await (isLost ? route.abort() : route.fallback());
  });
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await takeSelfie(page, PNG);
  await expect(page.locator("#found-progress")).toHaveText("Couldn’t check 1 photo. Check your signal, then tap Photos I’m in to try again.");
  await expect(page.getByText("None of the photos look like you.")).toBeHidden();
  await expect.poll(async () => (await keptOnPhone(page, event.id))?.checked).toEqual([p1]);

  isOffline = false;
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await expect(page.locator("#found-progress")).toHaveText("Checked 2 of 2");
  await expect(page.locator("#found-grid button.open")).toHaveAttribute("data-id", p2!);
});
