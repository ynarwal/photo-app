import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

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
  const gaveUp: (string | undefined)[] = [];
  await page.route("**/photos", (route) => {
    if (route.request().method() === "POST") {
      throughWorker++;
      gaveUp.push(/name="gave_up"\r\n\r\n([^\r]*)/.exec(route.request().postDataBuffer()?.toString("latin1") ?? "")?.[1]);
    }
    return route.continue();
  });
  await page.goto(`/e/${token}`);
  await joinAs(page, `Dee ${RUN}`);
  await page.locator("#pick").evaluate((pick) => {
    pick.dataset.direct = "1";
  });
  return { sent, throughWorker: () => throughWorker, gaveUp };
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
  const { sent, throughWorker, gaveUp } = await openWithDirectUploads(page, "Refused", 403);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1, { timeout: 30_000 });
  expect(sent.length).toBeGreaterThan(0);
  expect(throughWorker()).toBe(1);
  expect(gaveUp).toEqual([PHOTO_ID]);
});

test("photos go straight to storage again a little after the connection dropped once", async ({ page }) => {
  const { sent, throughWorker } = await openWithDirectUploads(page, "Dropped", 200);
  await page.route("**/stand-in-bucket/*", (route) => route.abort(), { times: 3 });
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1, { timeout: 30_000 });
  expect(throughWorker()).toBe(1);
  await page.unroute("**/stand-in-bucket/*");
  await page.route("**/stand-in-bucket/*", (route) => {
    sent.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200 });
  });
  sent.length = 0;

  await page.clock.setSystemTime(Date.now() + 60_000);
  const finished = page.waitForRequest(`**/photos/direct/${PHOTO_ID}`);
  await page.route(`**/photos/direct/${PHOTO_ID}`, (route) => route.fulfill({ status: 201, json: { id: PHOTO_ID, pending: false, saveName: "b.png" } }));
  await page.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await finished;
  expect(sent).toHaveLength(3);
  expect(throughWorker()).toBe(1);
});

test("a photo is added only once its original has been sent, even when the page and server offer to send it later", async ({ page }) => {
  const { sent } = await openWithDirectUploads(page, "Whole", 200);
  const link = (kind: string, type: string) => ({ url: `${BASE_URL}/stand-in-bucket/${kind}`, headers: { "content-type": type, "if-none-match": "*" } });
  const smallCopies = { id: PHOTO_ID, thumb: link("thumb", "image/jpeg"), display: link("display", "image/jpeg") };
  await page.route("**/photos/direct", (route) => {
    const sendsOriginalLater = (route.request().postData() ?? "").includes('name="original_hash"');
    return route.fulfill({ status: 201, json: sendsOriginalLater ? smallCopies : { ...smallCopies, original: link("original", "image/png") } });
  });
  let sentWhenAdded: string[] = [];
  await page.route(`**/photos/direct/${PHOTO_ID}`, (route) => {
    sentWhenAdded = [...sent];
    return route.fulfill({ status: 201, json: { id: PHOTO_ID, pending: false, saveName: "a.png" } });
  });
  await page.locator("#pick").evaluate((pick) => {
    pick.dataset.split = "1";
  });
  const added = page.waitForResponse(`**/photos/direct/${PHOTO_ID}`);
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await added;
  expect(sentWhenAdded.sort()).toEqual(["PUT display image/jpeg *", "PUT original image/png *", "PUT thumb image/jpeg *"]);
});

function photoFiles(count: number) {
  return Array.from({ length: count }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
}

// Every photo's files arrive, but the server doesn't answer that they did until release is called.
async function holdFinishing(page: Page) {
  let waiting = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/photos/direct/${PHOTO_ID}`, async (route) => {
    waiting++;
    await gate;
    return route.fulfill({ status: 500 });
  });
  return { waiting: () => waiting, release: () => release() };
}

test("the next photos are sent while the server is still finishing the ones before", async ({ page }) => {
  await openWithDirectUploads(page, "Overlap", 200);
  const finishing = await holdFinishing(page);
  await page.locator("#pick").setInputFiles(photoFiles(4));
  await expect.poll(finishing.waiting, { timeout: 15_000 }).toBe(4);
});

test("no more than three photos go through the Worker at once when direct uploads fail together", async ({ page }) => {
  test.setTimeout(60_000);
  await openWithDirectUploads(page, "Together", 200);
  const finishing = await holdFinishing(page);
  let inFlight = 0;
  let mostInFlight = 0;
  await page.route("**/photos", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    inFlight++;
    mostInFlight = Math.max(mostInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    inFlight--;
    return route.continue();
  });
  await page.locator("#pick").setInputFiles(photoFiles(5));
  await expect.poll(finishing.waiting, { timeout: 15_000 }).toBe(5);
  finishing.release();
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(5, { timeout: 30_000 });
  expect(mostInFlight).toBe(3);
});
