import { randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// RGBA, every pixel fully transparent.
function clearPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const rows = Buffer.alloc((width * 4 + 1) * height, 0);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("a transparent PNG gets a white thumbnail, not a black one", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('clear-${RUN}@example.com', 'Clear ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, `Clara ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "sticker.png", mimeType: "image/png", buffer: clearPng(64, 64) }]);
  const thumb = page.locator("#grid figure:not(.uploading) button.open img");
  await expect(thumb).toHaveAttribute("src", /\/photos\/[^/]+\/thumb$/);

  const src = (await thumb.getAttribute("src"))!;
  const bytes = await (await page.request.get(src)).body();
  const corner = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/jpeg" }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(1, 1, 1, 1).data];
  }, [...bytes]);
  const [red, green, blue] = corner;
  expect(Math.min(red, green, blue)).toBeGreaterThanOrEqual(250);
});
