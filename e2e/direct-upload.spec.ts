import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PHOTO_ID = "dddddddd-1111-2222-3333-444444444444";

// The end-to-end server has no R2 keys, so this page is told to send photos direct and the links lead back to a stand-in bucket.
async function openWithDirectUploads(page: Page, name: string, bucketStatus: number) {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('direct-${RUN}@example.com', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  const sent: string[] = [];
  const link = (kind: string, type: string) => ({ url: `${BASE_URL}/stand-in-bucket/${kind}`, headers: { "content-type": type, "if-none-match": "*" } });
  await page.route("**/photos/direct", (route) =>
    route.fulfill({ status: 201, json: { id: PHOTO_ID, original: link("original", "image/png"), thumb: link("thumb", "image/jpeg"), display: link("display", "image/jpeg") } }),
  );
  await page.route("**/stand-in-bucket/*", (route) => {
    const request = route.request();
    const headers = request.headers();
    sent.push(`${request.method()} ${new URL(request.url()).pathname.split("/").at(-1)} ${headers["content-type"]} ${headers["if-none-match"]}`);
    return route.fulfill({ status: bucketStatus });
  });
  let throughWorker = 0;
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST") throughWorker++;
    return route.continue();
  });
  await page.goto(`/e/${token}`);
  await joinAs(page, `Dee ${RUN}`);
  await page.locator("#pick").evaluate((pick) => {
    pick.dataset.direct = "1";
  });
  return { sent, throughWorker: () => throughWorker };
}

test("a photo's three files go to their links and not through the Worker", async ({ page }) => {
  const { sent, throughWorker } = await openWithDirectUploads(page, "Direct", 200);
  const finished = page.waitForRequest(`**/photos/direct/${PHOTO_ID}`);
  await page.route(`**/photos/direct/${PHOTO_ID}`, (route) => route.fulfill({ status: 201, json: { id: PHOTO_ID, pending: false, saveName: "a.png" } }));
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await finished;
  expect(sent.sort()).toEqual(["PUT display image/jpeg *", "PUT original image/png *", "PUT thumb image/jpeg *"]);
  expect(throughWorker()).toBe(0);
});

test("a photo goes through the Worker when the bucket refuses it", async ({ page }) => {
  const { sent, throughWorker } = await openWithDirectUploads(page, "Refused", 403);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1, { timeout: 30_000 });
  expect(sent.length).toBeGreaterThan(0);
  expect(throughWorker()).toBe(1);
});

test("with small copies first, the photo is added from its small copies and its original follows to a link of its own", async ({ page }) => {
  const { sent, throughWorker } = await openWithDirectUploads(page, "Split", 200);
  const link = (kind: string, type: string) => ({ url: `${BASE_URL}/stand-in-bucket/${kind}`, headers: { "content-type": type, "if-none-match": "*" } });
  let startForm = "";
  await page.route("**/photos/direct", (route) => {
    startForm = route.request().postData() ?? "";
    return route.fulfill({ status: 201, json: { id: PHOTO_ID, thumb: link("thumb", "image/jpeg"), display: link("display", "image/jpeg") } });
  });
  await page.route(`**/photos/direct/${PHOTO_ID}`, (route) => route.fulfill({ status: 201, json: { id: PHOTO_ID, pending: false, saveName: "a.png", awaitingOriginal: true } }));
  await page.route(`**/photos/${PHOTO_ID}/original-link`, (route) => route.fulfill({ json: link("original", "image/png") }));
  await page.route(`**/photos/${PHOTO_ID}/original-arrived`, (route) => route.fulfill({ json: { id: PHOTO_ID, complete: true } }));
  const arrived = page.waitForRequest(`**/photos/${PHOTO_ID}/original-arrived`);
  await page.locator("#pick").evaluate((pick) => {
    pick.dataset.split = "1";
  });
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await arrived;
  expect(startForm).toContain('name="original_hash"');
  expect(sent.slice(0, 2).sort()).toEqual(["PUT display image/jpeg *", "PUT thumb image/jpeg *"]);
  expect(sent.slice(2)).toEqual(["PUT original image/png *"]);
  expect(throughWorker()).toBe(0);
});
