import { createHash, randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const SCREEN = { width: 1280, height: 720 };

function crc32(bytes: Buffer): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

function png(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 120)]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]);
}

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const context = await browser.newContext({ viewport: SCREEN });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function eventWithPhotos(browser: Browser, name: string, sizes: [number, number][], displayRequests: string[] = []): Promise<Page> {
  const host = await signedInHost(browser, `layout-${name}-${RUN}@example.com`);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`${name} ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  // The slideshow comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${path.split("/").pop()}'`);

  const guest = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await guest.goto(path);
  await joinAs(guest, "Alma");
  const files = sizes.map(([w, h], i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(png(w, h)) }));
  // The slideshow orders photos by upload time, and uploads run side by side, so send them one at a time to keep their order.
  for (const [i, file] of files.entries()) {
    await guest.locator("#pick").setInputFiles(file);
    await expect(guest.locator("button.open")).toHaveCount(i + 1);
  }
  await guest.close();

  // The slow zoom scales each slide; measure the layout without it.
  await host.emulateMedia({ reducedMotion: "reduce" });
  host.on("request", (request) => {
    if (request.url().endsWith("/display")) displayRequests.push(request.url());
  });
  await host.goto(`${path}/slideshow`);
  return host;
}

test("portrait photos share a landscape slide, each at full height", async ({ browser }) => {
  test.setTimeout(90_000);
  const show = await eventWithPhotos(browser, "Portraits", [
    [300, 400],
    [300, 400],
    [300, 400],
  ]);
  const shown = show.locator("#stage img.on");
  await expect(shown).toHaveCount(2);
  const [left, right] = await Promise.all([shown.nth(0).boundingBox(), shown.nth(1).boundingBox()]);
  expect(left!.height).toBe(SCREEN.height);
  expect(right!.height).toBe(SCREEN.height);
  expect(right!.x).toBeGreaterThanOrEqual(left!.x + left!.width - 1);
  expect(left!.y).toBe(right!.y);
});

test("a landscape photo shows alone", async ({ browser }) => {
  test.setTimeout(90_000);
  const show = await eventWithPhotos(browser, "Landscape", [[400, 300]]);
  const shown = show.locator("#stage img.on");
  await expect(shown).toHaveCount(1);
  const box = await shown.boundingBox();
  expect(box!.width).toBe(SCREEN.width);
});

test("a landscape photo that is not shown next to a portrait is only downloaded as the next slide, once", async ({ browser }) => {
  test.setTimeout(90_000);
  const displayRequests: string[] = [];
  const show = await eventWithPhotos(
    browser,
    "Skipped",
    [
      [300, 400],
      [400, 300],
      [300, 400],
    ],
    displayRequests,
  );
  const shown = show.locator("#stage img.on");
  await expect(shown).toHaveCount(1);
  // The next slide is preloaded while this one is on screen, so exactly one more photo is fetched: the landscape one, alone.
  await expect.poll(() => displayRequests.length).toBe(2);
  expect(new Set(displayRequests).size).toBe(2);
  await expect(shown).toHaveCount(1);
});
