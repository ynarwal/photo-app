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

function grayPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const rows = Buffer.alloc((width + 1) * height, 128);
  for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("a 4000x3000 photo gets a 533x400 thumbnail", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('thumb-${RUN}@example.com', 'Thumb ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, `Thea ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "big.png", mimeType: "image/png", buffer: grayPng(4000, 3000) }]);
  const thumb = page.locator("#grid figure:not(.uploading) button.open img");
  await expect(thumb).toHaveAttribute("src", /\/photos\/[^/]+\/thumb$/);

  const src = (await thumb.getAttribute("src"))!;
  const bytes = await (await page.request.get(src)).body();
  const size = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/jpeg" }));
    return { width: bitmap.width, height: bitmap.height };
  }, [...bytes]);
  expect(size).toEqual({ width: 533, height: 400 });
});
