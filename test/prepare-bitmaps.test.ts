import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const TOKEN = "e5".repeat(16);

type Prepare = (file: File) => Promise<unknown>;

async function loadPrepare(bitmaps: { closed: number }[], failDraw: boolean): Promise<Prepare> {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Bitmaps", "2026-06-01", TOKEN, Date.now())
    .run();
  const page = await (await exports.default.fetch(`https://example.com/e/${TOKEN}`, { headers: { cookie: "guest_name=Cleo" } })).text();
  const start = page.indexOf("function drawJpeg(");
  const end = page.indexOf("const CLOUD_SVG");
  const source = page.slice(start, end);

  const createImageBitmap = async () => {
    const bitmap = { width: 4000, height: 3000, closed: 0, close() { this.closed += 1; } };
    bitmaps.push(bitmap);
    return bitmap;
  };
  const document = {
    createElement: () => ({
      getContext: () => ({ drawImage: () => { if (failDraw) throw new Error("draw failed"); } }),
      toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
    }),
  };
  const build = new Function("createImageBitmap", "document", "THUMB_SIZE", "DISPLAY_SIZE", `${source}\nreturn prepare;`);
  return build(createImageBitmap, document, 400, 1600) as Prepare;
}

it("closes the decoded bitmap once its copies are drawn", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, false);
  await prepare(new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

it("closes the bitmap of a HEIC photo after drawing the JPEG original", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, false);
  await prepare(new File(["x"], "a.heic", { type: "image/heic" }));
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

it("closes the bitmap even when drawing fails", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, true);
  await expect(prepare(new File(["x"], "a.jpg", { type: "image/jpeg" }))).rejects.toThrow("draw failed");
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});
