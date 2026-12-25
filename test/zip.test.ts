import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { zipLength, zipStream, type ZipEntry } from "../src/core/zip";

const ORIGIN = "https://example.com";

async function addEvent(token: string, name: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind("h@example.com", name, "2026-06-01", token, Date.now())
    .run();
}

async function upload(token: string, name: string, bytes: Uint8Array) {
  const body = new FormData();
  body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 3, 1)], "t.jpg", { type: "image/jpeg" }));
  await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

function readZip(buf: Uint8Array): { name: string; data: Uint8Array; crc: number; dosDate: number }[] {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = [];
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true);
    const dosDate = v.getUint16(p + 14, true);
    out.push({ name, crc, dosDate, data: buf.slice(start, start + size) });
    p += 46 + nameLen;
  }
  return out;
}

describe("download all", () => {
  it("downloads for an event with a non-Latin name", async () => {
    const token = "0b".repeat(16);
    await addEvent(token, "婚礼 2026");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip`);
    expect(response.status).toBe(200);
    const header = response.headers.get("content-disposition")!;
    expect(header).toContain('filename="2026.zip"');
    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent("婚礼-2026.zip")}`);
  });

  it("zips only this event's original photos, named by uploader and time", async () => {
    const a = "a1".repeat(16);
    const b = "b2".repeat(16);
    await addEvent(a, "Ana's Wedding!");
    await addEvent(b, "Other");
    await upload(a, "Cleo", imageBytes("image/jpeg", [1, 2, 3, 4, 5]));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await upload(a, "Dan", imageOfSize("image/jpeg", 100_000, 9));
    await upload(b, "Eve", imageBytes("image/jpeg", [7, 7]));

    const response = await exports.default.fetch(`${ORIGIN}/e/${a}/photos.zip`);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toBe("attachment; filename=\"ana-s-wedding.zip\"; filename*=UTF-8''ana-s-wedding.zip");
    const files = readZip(new Uint8Array(await response.arrayBuffer()));
    expect(files).toHaveLength(2);
    expect(files[0]!.name).toMatch(/^cleo-\d{8}T\d{6}-[0-9a-f]{8}\.jpg$/);
    expect(files[1]!.name).toMatch(/^dan-/);
    expect([...files[0]!.data]).toEqual([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5]);
    expect(files[1]!.data).toHaveLength(100_000);
    expect(files.some((f) => f.name.startsWith("eve"))).toBe(false);
    expect(files[0]!.crc).toBe(0xbea85188);
  });

  it("dates entries by when the photo was taken, or uploaded when that is unknown", async () => {
    const token = "c3".repeat(16);
    await addEvent(token, "Dates");
    await upload(token, "Cleo", imageBytes("image/jpeg", [1]));
    await upload(token, "Dan", imageBytes("image/jpeg", [2]));
    const taken = Date.UTC(2024, 4, 17, 12, 30, 40);
    await env.DB.prepare("UPDATE photos SET taken_at = ? WHERE guest_name = 'Cleo' AND event_id = (SELECT id FROM events WHERE share_token = ?)").bind(taken, token).run();
    const uploaded = (await env.DB.prepare("SELECT created_at FROM photos WHERE guest_name = 'Dan' AND event_id = (SELECT id FROM events WHERE share_token = ?)").bind(token).first<{ created_at: number }>())!.created_at;

    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip`);
    const files = readZip(new Uint8Array(await response.arrayBuffer()));
    const cleo = files.find((f) => f.name.startsWith("cleo-"))!;
    const dan = files.find((f) => f.name.startsWith("dan-"))!;
    expect(cleo.name).toContain("-20240517T123040-");
    expect(cleo.dosDate).toBe(((2024 - 1980) << 9) | (5 << 5) | 17);
    const uploadedStamp = new Date(uploaded).toISOString().replace(/[-:]/g, "").slice(0, 15);
    expect(dan.name).toContain(`-${uploadedStamp}-`);
  });

  it("returns 404 for unknown links and offers the button on the event page", async () => {
    expect((await exports.default.fetch(`${ORIGIN}/e/${"f".repeat(32)}/photos.zip`)).status).toBe(404);
    const token = "e9".repeat(16);
    await addEvent(token, "Party");
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    expect(page).toContain(`href="/e/${token}/photos.zip"`);
    expect(page).toContain("Download all");
  });
});

describe("download selected", () => {
  it("zips only the selected photos of this event", async () => {
    const a = "d4".repeat(16);
    const b = "e5".repeat(16);
    await addEvent(a, "Sel A");
    await addEvent(b, "Sel B");
    await upload(a, "Cleo", imageBytes("image/jpeg", [1]));
    await upload(a, "Dan", imageBytes("image/jpeg", [2, 2]));
    await upload(a, "Fay", imageBytes("image/jpeg", [3, 3, 3]));
    await upload(b, "Eve", imageBytes("image/jpeg", [7]));
    const rows = async (token: string) =>
      (await env.DB.prepare("SELECT id FROM photos WHERE event_id = (SELECT id FROM events WHERE share_token = ?) ORDER BY rowid").bind(token).all<{ id: string }>()).results.map((r) => r.id);
    const second = (await rows(a))[1]!;
    const other = (await rows(b))[0]!;

    const response = await exports.default.fetch(`${ORIGIN}/e/${a}/photos.zip?ids=${second},${other}`);
    const files = readZip(new Uint8Array(await response.arrayBuffer()));
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toMatch(/^dan-/);
    expect(files[0]!.name).toContain(second.slice(0, 8));
  });

  it("rejects empty and oversized selections", async () => {
    const token = "f6".repeat(16);
    await addEvent(token, "Cap");
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip?ids=`)).status).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => `id${i}`).join(",");
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip?ids=${many}`)).status).toBe(400);
  });

  it("offers Select mode on the event page", async () => {
    const token = "a7".repeat(16);
    await addEvent(token, "Pick");
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } })).text();
    expect(page).toContain('id="select-toggle"');
    expect(page).toContain('id="selected-download"');
  });
});

describe("zip content-length", () => {
  for (const count of [1, 5]) {
    it(`equals the streamed bytes for ${count} photo(s)`, async () => {
      const token = `${count}e`.repeat(16);
      await addEvent(token, "Length");
      for (let i = 0; i < count; i++) await upload(token, "Ann", imageOfSize("image/jpeg", 100 + i * 37, i + 1));
      const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip`);
      const body = new Uint8Array(await res.arrayBuffer());
      expect(body.length).toBeGreaterThan(count * 100);
      expect(res.headers.get("content-length")).toBe(String(body.length));
    });
  }

  it("sends no length when a photo's file is missing", async () => {
    await addEvent("cd".repeat(16), "Missing");
    await upload("cd".repeat(16), "Ann", imageOfSize("image/jpeg", 50, 1));
    await upload("cd".repeat(16), "Ann", imageOfSize("image/jpeg", 60, 2));
    const listed = await env.PHOTOS.list({ prefix: "events/" });
    const original = listed.objects.find((o) => o.key.endsWith("/original") && o.size === 50)!;
    await env.PHOTOS.delete(original.key);
    const res = await exports.default.fetch(`${ORIGIN}/e/${"cd".repeat(16)}/photos.zip`);
    await res.arrayBuffer();
    expect(res.headers.get("content-length")).toBeNull();
  });

  it("still ends at the promised byte when a photo is deleted during the download", async () => {
    const photo = (name: string, bytes: Uint8Array | null, size: number): ZipEntry => ({ name, time: Date.now(), size, open: async () => bytes && new Blob([bytes]).stream() });
    const entries = [photo("ann-1.jpg", null, 200_000), photo("ann-2.webp", null, 10), photo("ann-3.jpg", new Uint8Array(70).fill(3), 70)];
    const zip = new Uint8Array(await new Response(zipStream(entries)).arrayBuffer());
    expect(zip.length).toBe(zipLength(entries));
    const files = readZip(zip);
    expect(files.map((file) => file.name)).toEqual(["ann-1.txt", "ann-2-.txt", "ann-3.jpg"]);
    expect(new TextDecoder().decode(files[0]!.data).trim()).toBe("This photo was deleted while the zip was downloading.");
    expect(files[2]!.data).toEqual(new Uint8Array(70).fill(3));
  });
});
