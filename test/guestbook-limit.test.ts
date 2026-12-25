import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { NOTES_PER_HOUR, VOICES_PER_HOUR } from "../src/features/guestbook/queries";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST = "gb-limit-host@example.com";
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const NOTE_LIMIT_MESSAGE = "You’ve left a lot of notes in the last hour. You can add more shortly.";
const VOICE_LIMIT_MESSAGE = "You’ve left a lot of voice messages in the last hour. You can add more shortly.";

async function makeEvent() {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Limit party', '2026-06-01', ?, ?, ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), Date.now() + 90 * 86400_000)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

async function hostCookie() {
  const token = `tok-gb-limit-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  return `session=${token}`;
}

const guestCookie = async (token: string, guestId: string) => `guest_name=Ann; ${await signedGuestCookie(token, guestId)}`;

const postNote = (token: string, cookie: string, body = "Lovely day") =>
  exports.default.fetch(`${ORIGIN}/e/${token}/guestbook`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ body }),
  });

const postVoice = (token: string, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/voice?duration=5`, {
    method: "POST",
    headers: { cookie, "content-type": "audio/webm" },
    body: WEBM,
  });

const entryCount = async (eventId: number) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM guestbook WHERE event_id = ?").bind(eventId).first<{ n: number }>())!.n;
const storedAudio = async (eventId: number) => (await env.PHOTOS.list({ prefix: `events/${eventId}/guestbook/` })).objects.length;
const countedGuests = async (eventId: number) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM event_guests WHERE event_id = ?").bind(eventId).first<{ n: number }>())!.n;

async function fill(token: string, cookie: string, count: number, post: (token: string, cookie: string) => Promise<Response>) {
  for (let i = 0; i < count; i++) expect((await post(token, cookie)).status).toBe(201);
}

describe("the hourly limit on a guest's guestbook entries", () => {
  it("takes notes up to the limit, then refuses the next with one message and saves nothing", async () => {
    const { id, token } = await makeEvent();
    const cookie = await guestCookie(token, crypto.randomUUID());
    await fill(token, cookie, NOTES_PER_HOUR, postNote);
    const refused = await postNote(token, cookie, "One too many");
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe(NOTE_LIMIT_MESSAGE);
    expect(await entryCount(id)).toBe(NOTES_PER_HOUR);
  });

  it("takes voice messages up to the limit, then refuses the next and stores no audio for it", async () => {
    const { id, token } = await makeEvent();
    const cookie = await guestCookie(token, crypto.randomUUID());
    await fill(token, cookie, VOICES_PER_HOUR, postVoice);
    const refused = await postVoice(token, cookie);
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe(VOICE_LIMIT_MESSAGE);
    expect(await entryCount(id)).toBe(VOICES_PER_HOUR);
    expect(await storedAudio(id)).toBe(VOICES_PER_HOUR);
  });

  it("counts notes and voice messages apart", async () => {
    const { token } = await makeEvent();
    const cookie = await guestCookie(token, crypto.randomUUID());
    await fill(token, cookie, VOICES_PER_HOUR, postVoice);
    expect((await postNote(token, cookie)).status).toBe(201);
  });

  it("still takes entries from another guest in the event, and from the same guest in another event", async () => {
    const [first, other] = [await makeEvent(), await makeEvent()];
    const guest = crypto.randomUUID();
    await fill(first.token, await guestCookie(first.token, guest), NOTES_PER_HOUR, postNote);
    expect((await postNote(first.token, await guestCookie(first.token, guest))).status).toBe(429);
    expect((await postNote(first.token, await guestCookie(first.token, crypto.randomUUID()))).status).toBe(201);
    expect((await postNote(other.token, await guestCookie(other.token, guest))).status).toBe(201);
  });

  it("lets the guest leave notes again once the hour has passed", async () => {
    const { id, token } = await makeEvent();
    const cookie = await guestCookie(token, crypto.randomUUID());
    await fill(token, cookie, NOTES_PER_HOUR, postNote);
    expect((await postNote(token, cookie)).status).toBe(429);
    await env.DB.prepare("UPDATE guestbook SET created_at = created_at - 3600000 WHERE event_id = ?").bind(id).run();
    expect((await postNote(token, cookie)).status).toBe(201);
  });

  it("does not count a guest towards the plan for a refused entry", async () => {
    const { id, token } = await makeEvent();
    const guest = crypto.randomUUID();
    const insert = env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at, guest_id) VALUES (?, ?, 'Ann', 'hi', ?, ?)");
    await env.DB.batch(Array.from({ length: NOTES_PER_HOUR }, () => insert.bind(crypto.randomUUID(), id, Date.now(), guest)));
    expect((await postNote(token, await guestCookie(token, guest))).status).toBe(429);
    expect(await countedGuests(id)).toBe(0);
  });

  it("never limits the host", async () => {
    const { token } = await makeEvent();
    const host = await hostCookie();
    await fill(token, host, NOTES_PER_HOUR + 3, postNote);
    await fill(token, host, VOICES_PER_HOUR + 3, postVoice);
  });
});
