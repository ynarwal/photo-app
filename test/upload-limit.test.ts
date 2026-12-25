import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
let TOKEN = "";
let OTHER_TOKEN = "";
let n = 0;
beforeEach(() => {
  n++;
  TOKEN = `a${n}`.padEnd(32, "f");
  OTHER_TOKEN = `b${n}`.padEnd(32, "9");
});
const GUEST = "11111111-1111-1111-1111-111111111111";
const OTHER_GUEST = "22222222-2222-2222-2222-222222222222";
const LIMIT = 500;

async function addEvent(token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function fillHistory(eventId: number, guest: string, createdAt: number) {
  const insert = env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) VALUES (?, ?, 'Zoe', 'image/jpeg', ?, ?)");
  await env.DB.batch(Array.from({ length: LIMIT }, () => insert.bind(crypto.randomUUID(), eventId, createdAt, guest)));
}

let uploadCount = 0;
async function upload(token: string, guest: string, extraCookie = "") {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", 10 + ++uploadCount)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  const cookie = `guest_name=Zoe; ${await signedGuestCookie(token, guest)}${extraCookie}`;
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
}

const count = (eventId: number) => env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<{ n: number }>();

describe("upload limit", () => {
  it("refuses the 501st photo in an hour with a 429 and stores nothing", async () => {
    const eventId = await addEvent(TOKEN);
    await fillHistory(eventId, GUEST, Date.now() - 60_000);
    const response = await upload(TOKEN, GUEST);
    expect(response.status).toBe(429);
    expect(await response.text()).toBe("You’ve added 500 photos in the last hour. Please wait a little and try again.");
    expect((await count(eventId))!.n).toBe(LIMIT);
  });

  it("accepts the upload when the 500 are older than an hour", async () => {
    const eventId = await addEvent(TOKEN);
    await fillHistory(eventId, GUEST, Date.now() - 61 * 60_000);
    expect((await upload(TOKEN, GUEST)).status).toBe(201);
  });

  it("still accepts another guest and the same guest in another event", async () => {
    const eventId = await addEvent(TOKEN);
    await addEvent(OTHER_TOKEN);
    await fillHistory(eventId, GUEST, Date.now() - 60_000);
    expect((await upload(TOKEN, OTHER_GUEST)).status).toBe(201);
    expect((await upload(OTHER_TOKEN, GUEST)).status).toBe(201);
  });

  it("never limits the host", async () => {
    const eventId = await addEvent(TOKEN);
    await fillHistory(eventId, GUEST, Date.now() - 60_000);
    const sessionToken = "host-session-token";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionToken));
    const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(tokenHash, "h@example.com", Date.now() + 3600_000).run();
    expect((await upload(TOKEN, GUEST, `; session=${sessionToken}`)).status).toBe(201);
  });
});
