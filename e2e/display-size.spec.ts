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

async function uploadedDisplaySize(page: import("@playwright/test").Page, label: string, width: number, height: number) {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('display-${label}-${RUN}@example.com', 'Display ${label} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  await page.goto(`/e/${token}`);
  await joinAs(page, `Dee ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "shot.png", mimeType: "image/png", buffer: grayPng(width, height) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  const found = JSON.parse(runSql(`SELECT p.id FROM photos p JOIN events e ON e.id = p.event_id WHERE e.share_token = '${token}'`));
  const id = found[0].results[0].id as string;
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    const bitmap = await createImageBitmap(await response.blob());
    return { width: bitmap.width, height: bitmap.height };
  }, `/e/${token}/photos/${id}/display`);
}

test("a 12000x2000 panorama keeps at least 600px of height in its display copy", async ({ page }) => {
  const size = await uploadedDisplaySize(page, "pano", 12000, 2000);
  expect(size.height).toBeGreaterThanOrEqual(600);
  expect(size.width).toBeLessThanOrEqual(4096);
});

test("a 4000x3000 photo still gets a display copy 1600px wide", async ({ page }) => {
  const size = await uploadedDisplaySize(page, "plain", 4000, 3000);
  expect(size.width).toBe(1600);
});
