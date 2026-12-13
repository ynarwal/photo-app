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

test("copies are made in a worker and the main thread has no long task meanwhile", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('worker-${RUN}@example.com', 'Worker ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  await page.addInitScript(() => {
    const state = { workers: [] as string[], longTasks: [] as number[] };
    (window as unknown as { prepareState: typeof state }).prepareState = state;
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        state.workers.push(String(url));
      }
    };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) state.longTasks.push(entry.duration);
    }).observe({ type: "longtask", buffered: true });
  });

  await page.goto(`/e/${token}`);
  await joinAs(page, `Wes ${RUN}`);
  await page.evaluate(() => {
    (window as unknown as { prepareState: { longTasks: number[] } }).prepareState.longTasks.length = 0;
  });
  await page.locator("#pick").setInputFiles([{ name: "big.png", mimeType: "image/png", buffer: grayPng(6000, 1000) }]);
  await expect(page.locator("#grid figure")).toHaveCount(1);

  const state = await page.evaluate(() => (window as unknown as { prepareState: { workers: string[]; longTasks: number[] } }).prepareState);
  expect(state.workers.some((url) => /\/assets\/prepare-worker\.[0-9a-f]+\.js$/.test(url))).toBe(true);
  expect(Math.max(0, ...state.longTasks)).toBeLessThan(50);
});
