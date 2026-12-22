import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const ME = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

async function makeEvent(token: string): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('found@example.com', 'Found', '2026-06-01', ?, ?, ?) RETURNING id",
  )
    .bind(token, Date.now(), Date.now() + 86_400_000)
    .first<{ id: number }>();
  return row!.id;
}

function photoId(n: number): string {
  return `${n.toString(16).padStart(8, "0")}-0000-0000-0000-000000000000`;
}

async function addPhoto(eventId: number, id: string, fields: { approved?: number; held?: number; guestId?: string } = {}) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, held, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?, ?)")
    .bind(id, eventId, Date.now(), fields.approved ?? 1, fields.held ?? 0, fields.guestId ?? OTHER)
    .run();
  await env.PHOTOS.put(`events/${eventId}/${id}/original`, `orig-${id}`);
}

function zipNames(buf: Uint8Array): string[] {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const nameLength = v.getUint16(p + 28, true);
    names.push(new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLength)));
    p += 46 + nameLength + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return names;
}

function downloadFound(token: string, ids: string[], cookie = `guest_name=Me; guest_id_${token}=${ME}`) {
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip`, { method: "POST", headers: { cookie }, body: new URLSearchParams({ ids: ids.join(",") }) });
}

describe("downloading the photos I'm in", () => {
  it("zips more than 50 found photos, each exactly once", async () => {
    const token = "f1".repeat(16);
    const id = await makeEvent(token);
    const ids = Array.from({ length: 120 }, (_, i) => photoId(i + 1));
    for (const photo of ids) await addPhoto(id, photo);
    const response = await downloadFound(token, [...ids, ids[0]!, ids[1]!]);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    const names = zipNames(new Uint8Array(await response.arrayBuffer()));
    expect(names).toHaveLength(120);
    expect(new Set(names.map((name) => name.slice(-12, -4))).size).toBe(120);
  });

  it("leaves out photos the guest may not see, and other events' photos", async () => {
    const token = "f2".repeat(16);
    const id = await makeEvent(token);
    const otherId = await makeEvent("f3".repeat(16));
    const seen = photoId(0xaa01);
    const unapproved = photoId(0xaa02);
    const held = photoId(0xaa03);
    const mine = photoId(0xaa04);
    const elsewhere = photoId(0xaa05);
    await addPhoto(id, seen);
    await addPhoto(id, unapproved, { approved: 0 });
    await addPhoto(id, held, { held: 1 });
    await addPhoto(id, mine, { held: 1, guestId: ME });
    await addPhoto(otherId, elsewhere);
    const names = zipNames(new Uint8Array(await (await downloadFound(token, [seen, unapproved, held, mine, elsewhere])).arrayBuffer()));
    expect(names.map((name) => name.slice(-12, -4)).sort()).toEqual([seen.slice(0, 8), mine.slice(0, 8)].sort());
  });

  it("follows the reveal: before it, a guest gets only their own photos", async () => {
    const token = "f4".repeat(16);
    const id = await makeEvent(token);
    await env.DB.prepare("UPDATE events SET reveal_mode = 'never' WHERE id = ?").bind(id).run();
    const theirs = photoId(0xbb01);
    const mine = photoId(0xbb02);
    await addPhoto(id, theirs);
    await addPhoto(id, mine, { guestId: ME });
    const names = zipNames(new Uint8Array(await (await downloadFound(token, [theirs, mine])).arrayBuffer()));
    expect(names.map((name) => name.slice(-12, -4))).toEqual([mine.slice(0, 8)]);
  });

  it("refuses an empty list", async () => {
    const token = "f5".repeat(16);
    await makeEvent(token);
    const response = await downloadFound(token, []);
    expect(response.status).toBe(400);
  });
});

it("refuses more than 10,000 photos at once", async () => {
  const token = "f6".repeat(16);
  await makeEvent(token);
  const listOf = (count: number) => Array.from({ length: count }, (_, i) => String(i));
  expect((await downloadFound(token, listOf(10_001))).status).toBe(400);
  const most = await downloadFound(token, listOf(10_000));
  expect(most.status).toBe(200);
  await most.arrayBuffer();
});
