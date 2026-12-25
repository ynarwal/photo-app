import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes, imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const FILE = imageBytes("image/jpeg", [4, 2, 4, 2]);

// The album the last answer said the photo is in.
let saidAlbum: string | undefined;

async function makeEvent() {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  return { token, eventId: row!.id, cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` };
}

async function makeAlbum(eventId: number, name: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, ?, 1) RETURNING id").bind(eventId, name, Date.now()).first<{ id: number }>();
  return row!.id;
}

async function send(token: string, cookie: string, album: string): Promise<string> {
  const body = new FormData();
  body.append("original", new File([FILE], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  body.append("album", album);
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
  expect(response.status).toBe(201);
  const saved = (await response.json()) as { id: string; album?: string };
  saidAlbum = saved.album;
  return saved.id;
}

async function claim(token: string, cookie: string, album: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", FILE);
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/known`, {
    method: "POST",
    body: JSON.stringify({ hash, album }),
    headers: { cookie, "content-type": "application/json" },
  });
  const found = (await response.json()) as { known: boolean; id: string; album?: string };
  expect(found.known).toBe(true);
  saidAlbum = found.album;
  return found.id;
}

const albumOf = (id: string) => env.DB.prepare("SELECT album_id FROM photos WHERE id = ?").bind(id).first("album_id");

describe.each([
  { route: "sent again", again: send },
  { route: "recognised before it is sent", again: claim },
])("a photo the event already has, $route", ({ again }) => {
  it("is filed in the challenge it was picked for", async () => {
    const { token, eventId, cookie } = await makeEvent();
    const dance = await makeAlbum(eventId, "The first dance");
    const id = await send(token, cookie, "");
    expect(await albumOf(id)).toBeNull();
    expect(await again(token, cookie, String(dance))).toBe(id);
    expect(await albumOf(id)).toBe(dance);
    expect(saidAlbum).toBe(String(dance));
  });

  it("stays in the album it is already in", async () => {
    const { token, eventId, cookie } = await makeEvent();
    const [dance, cake] = [await makeAlbum(eventId, "The first dance"), await makeAlbum(eventId, "The cake")];
    const id = await send(token, cookie, String(cake));
    expect(saidAlbum).toBe(String(cake));
    await again(token, cookie, String(dance));
    expect(await albumOf(id)).toBe(cake);
    expect(saidAlbum, "the page is told it isn't in the album it was picked for").toBe(String(cake));
    await again(token, cookie, "");
    expect(await albumOf(id)).toBe(cake);
  });
});

describe("a recognised photo", () => {
  it.each(["another event's album", "not a number", 7, null])("is kept out of an album it can't go in: %s", async (kind) => {
    const { token, cookie } = await makeEvent();
    const other = await makeEvent();
    const album = kind === "another event's album" ? String(await makeAlbum(other.eventId, "Theirs")) : kind;
    const id = await send(token, cookie, "");
    expect(await claim(token, cookie, album)).toBe(id);
    expect(await albumOf(id)).toBeNull();
    expect(saidAlbum).toBeUndefined();
  });
});
