import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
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

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.locator("#found-grid figure")).toHaveCount(0);
  await expect.poll(() => optins(event.id)).toBe(0);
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

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.locator("#found-grid figure")).toHaveCount(0);
  await expect(page.locator("#found-results")).toBeHidden();
  await expect.poll(() => optins(event.id)).toBe(0);

  await page.getByRole("button", { name: "All photos" }).click();
  await expect(page.locator("#grid figure")).toHaveCount(3);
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
  await optinSwitch.uncheck();
  await expect.poll(() => optins(event.id)).toBe(0);
  await expect(page.locator("#found-results")).toBeHidden();
});
