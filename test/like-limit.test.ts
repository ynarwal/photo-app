import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { deleteOldLikeAttempts } from "../src/features/photo-actions/queries";
import worker from "../src/index";

const ORIGIN = "https://example.com";
const HOST = "host@example.com";
const LIMIT = 500;
const HOUR_MS = 3600_000;
const MESSAGE = "You’ve liked a lot of photos in the last hour. Please wait a little and try again.";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup(token: string): Promise<{ eventId: number; photo: string }> {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(HOST, "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` },
  });
  return { eventId: event!.id, photo: ((await res.json()) as { id: string }).id };
}

const guestCookie = async (token: string, guestId: string) => `guest_name=Bob; ${await signedGuestCookie(token, guestId)}`;

const like = (token: string, photo: string, cookie: string, method = "POST") =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${photo}/like`, { method, headers: { cookie } });

async function likeCount(photo: string): Promise<number> {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM guest_likes WHERE photo_id = ?").bind(photo).first<{ n: number }>())!.n;
}

async function fillHour(eventId: number, guestId: string, at = Date.now()) {
  const insert = env.DB.prepare("INSERT INTO like_attempts (event_id, guest_id, attempted_at) VALUES (?, ?, ?)");
  await env.DB.batch(Array.from({ length: LIMIT }, () => insert.bind(eventId, guestId, at)));
}

describe("the hourly limit on a guest's likes", () => {
  it("lets a guest like and unlike 500 times, then refuses the next with a message and changes nothing", async () => {
    const token = "a1".repeat(16);
    const { photo } = await setup(token);
    const cookie = await guestCookie(token, crypto.randomUUID());
    const statuses = [];
    for (let i = 0; i < LIMIT; i++) statuses.push((await like(token, photo, cookie, i % 2 === 0 ? "POST" : "DELETE")).status);
    expect(statuses.every((status) => status === 200)).toBe(true);
    expect(await likeCount(photo)).toBe(0);
    const refused = await like(token, photo, cookie);
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe(MESSAGE);
    expect(await likeCount(photo)).toBe(0);
  });

  it("refuses an unlike past the limit and keeps the like", async () => {
    const token = "a2".repeat(16);
    const { eventId, photo } = await setup(token);
    const guest = crypto.randomUUID();
    const cookie = await guestCookie(token, guest);
    expect((await like(token, photo, cookie)).status).toBe(200);
    await fillHour(eventId, guest);
    expect((await like(token, photo, cookie, "DELETE")).status).toBe(429);
    expect(await likeCount(photo)).toBe(1);
  });

  it("still takes likes from another guest in the event, and from the same guest in another event", async () => {
    const [token, otherToken] = ["a3".repeat(16), "a4".repeat(16)];
    const [event, other] = [await setup(token), await setup(otherToken)];
    const guest = crypto.randomUUID();
    await fillHour(event.eventId, guest);
    expect((await like(token, event.photo, await guestCookie(token, guest))).status).toBe(429);
    const another = await like(token, event.photo, await guestCookie(token, crypto.randomUUID()));
    expect(another.status).toBe(200);
    expect(await another.json()).toEqual({ liked: true, count: 1 });
    expect((await like(otherToken, other.photo, await guestCookie(otherToken, guest))).status).toBe(200);
  });

  it("lets the guest like again once the hour has passed, and clears the old count", async () => {
    const token = "a5".repeat(16);
    const { eventId, photo } = await setup(token);
    const guest = crypto.randomUUID();
    const cookie = await guestCookie(token, guest);
    await fillHour(eventId, guest);
    expect((await like(token, photo, cookie)).status).toBe(429);
    await env.DB.prepare("UPDATE like_attempts SET attempted_at = attempted_at - ?").bind(HOUR_MS).run();
    expect((await like(token, photo, cookie)).status).toBe(200);
    await deleteOldLikeAttempts(env, Date.now());
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM like_attempts").first<{ n: number }>();
    expect(left!.n).toBe(1);
  });

  it("clears like attempts older than an hour in the scheduled jobs", async () => {
    const token = "a8".repeat(16);
    const { eventId } = await setup(token);
    await env.DB.prepare("INSERT INTO like_attempts (event_id, guest_id, attempted_at) VALUES (?1, 'old', ?2), (?1, 'new', ?3)")
      .bind(eventId, Date.now() - 2 * HOUR_MS, Date.now())
      .run();
    const controller = { cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController;
    await worker.scheduled(controller, env);
    const left = await env.DB.prepare("SELECT guest_id FROM like_attempts WHERE guest_id IN ('old', 'new')").all<{ guest_id: string }>();
    expect(left.results.map((row) => row.guest_id)).toEqual(["new"]);
  });

  it("never limits the host", async () => {
    const token = "a6".repeat(16);
    const { eventId, photo } = await setup(token);
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-like-limit-host"), HOST, Date.now() + HOUR_MS)
      .run();
    const hostId = crypto.randomUUID();
    await fillHour(eventId, hostId);
    const cookie = `session=tok-like-limit-host; guest_name=Host; ${await signedGuestCookie(token, hostId)}`;
    expect((await like(token, photo, cookie)).status).toBe(200);
    expect(await likeCount(photo)).toBe(1);
  });

  it("counts a like sent with a made-up id under a new signed id instead", async () => {
    const token = "a7".repeat(16);
    const { photo } = await setup(token);
    const madeUp = crypto.randomUUID();
    const unsigned = await like(token, photo, `guest_name=Bob; guest_id_${token}=${madeUp}`);
    expect(unsigned.status).toBe(200);
    expect(unsigned.headers.get("set-cookie")).toMatch(new RegExp(`^guest_id_${token}=[0-9a-f-]{36}\\.[0-9a-f]+;`));
    expect(unsigned.headers.get("set-cookie")).not.toContain(madeUp);
    const ids = await env.DB.prepare("SELECT guest_id FROM like_attempts").all<{ guest_id: string }>();
    expect(ids.results.map((row) => row.guest_id)).not.toContain(madeUp);
  });
});
