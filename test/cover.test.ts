import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup(token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(`s-${token}`), "host@example.com", Date.now() + 3600_000)
    .run();
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
    .run();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
  return { id: ((await res.json()) as { id: string }).id, host: `session=s-${token}` };
}

const setCover = (token: string, id: string, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/cover`, { method: "POST", headers: { cookie } });

const coverOf = (token: string) =>
  env.DB.prepare("SELECT cover_photo_id FROM events WHERE share_token = ?").bind(token).first<{ cover_photo_id: string | null }>();

describe("use as cover", () => {
  it("lets only the host set the cover from a photo", async () => {
    const token = "c1".repeat(16);
    const { id, host } = await setup(token);
    expect((await setCover(token, id, "guest_name=Ann")).status).toBe(403);
    expect((await coverOf(token))!.cover_photo_id).toBeNull();
    expect((await setCover(token, id, host)).status).toBe(204);
    expect((await coverOf(token))!.cover_photo_id).toBe(id);
  });

  it("404s for a photo in another event", async () => {
    const token = "c2".repeat(16);
    const { id } = await setup(token);
    const other = "c3".repeat(16);
    const otherSetup = await setup(other);
    expect((await setCover(other, id, otherSetup.host)).status).toBe(404);
    expect((await coverOf(other))!.cover_photo_id).toBeNull();
  });

  it("keeps held and unapproved photos out of the cover picker and off the cover", async () => {
    const token = "c5".repeat(16);
    const { id: shared, host } = await setup(token);
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    for (const [id, approved, held] of [["held-cover", 1, 1], ["pending-cover", 0, 0]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, held) VALUES (?, ?, 'Bo', 'image/jpeg', ?, ?, ?)")
        .bind(id, event!.id, Date.now(), approved, held)
        .run();
    }
    const picker = await exports.default.fetch(`${ORIGIN}/host/events/${event!.id}/cover-photos`, { headers: { cookie: host } });
    expect(((await picker.json()) as { ids: string[] }).ids).toEqual([shared]);
    expect((await setCover(token, "held-cover", host)).status).toBe(404);
    expect((await setCover(token, "pending-cover", host)).status).toBe(404);
    expect((await coverOf(token))!.cover_photo_id).toBeNull();
  });

  it("shows the button only to the host", async () => {
    const token = "c4".repeat(16);
    const { host } = await setup(token);
    const page = async (cookie: string) => (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie } })).text();
    expect(await page("guest_name=Bob")).not.toContain('id="use-as-cover"');
    expect(await page(`${host}; guest_name=Host`)).toContain('id="use-as-cover"');
  });
});

it("hands the cover picker 30 photos at a time, and says whether there are more", async () => {
  const token = "c6".repeat(16);
  const { host } = await setup(token);
  const eventId = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<number>("id");
  const addPhotos = (from: number, to: number) =>
    env.DB.batch(Array.from({ length: to - from }, (_, i) => env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Bo', 'image/jpeg', 1)").bind(`picker-${from + i}`, eventId)));
  const picker = async (offset: number) => {
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${eventId}/cover-photos?offset=${offset}`, { headers: { cookie: host } });
    return (await res.json()) as { ids: string[]; more: boolean };
  };
  await addPhotos(1, 30);
  const exactlyOnePage = await picker(0);
  expect([exactlyOnePage.ids.length, exactlyOnePage.more]).toEqual([30, false]);

  await addPhotos(30, 32);
  const [first, second] = [await picker(0), await picker(30)];
  expect([first.ids.length, first.more, second.ids.length, second.more]).toEqual([30, true, 2, false]);
  expect(new Set([...first.ids, ...second.ids]).size).toBe(32);
});
