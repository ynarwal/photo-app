import { dueGuestNotifications } from "../src/features/notifications/queries";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "../src/core/event";
import { guestPhotosMessage, notifyEveryone, notifyGuests } from "../src/features/notifications/notify";
import { approveAll, approvePhoto } from "../src/features/photo-review/queries";
import { releaseHeld } from "../src/features/photo-files/queries";

const ORIGIN = "https://example.com";
const MINUTE = 60 * 1000;
const DEVICE = "https://fcm.googleapis.com/fcm/send/guest-device";
const KEYS = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
const ME = "11111111-0000-0000-0000-000000000001";
const ANN = "22222222-0000-0000-0000-000000000002";
const HOST = "guest-push-host@example.com";

type Event = { id: number; token: string };

async function makeEvent(changes: Record<string, string | number> = {}): Promise<Event> {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Ana’s wedding', '2099-01-01', ?, ?, 'free') RETURNING id")
    .bind(HOST, token, Date.now() - 600 * MINUTE)
    .first<{ id: number }>();
  const event = { id: row!.id, token };
  await change(event, changes);
  return event;
}

async function change({ id }: Event, changes: Record<string, string | number | null>): Promise<void> {
  for (const [column, value] of Object.entries(changes)) await env.DB.prepare(`UPDATE events SET ${column} = ? WHERE id = ?`).bind(value, id).run();
}

async function addPhoto({ id }: Event, { guest = ANN as string | null, approved = 1, held = 0, at = Date.now() - 5 * MINUTE } = {}): Promise<string> {
  const photo = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, approved, held) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?, ?)").bind(photo, id, at, guest, approved, held).run();
  return photo;
}

async function post({ token }: Event, path: string, body: unknown, cookie = `guest_id_${token}=${ME}`): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/e/${token}/notifications${path}`, { method: "POST", headers: { cookie }, body: JSON.stringify(body) });
}

const turnOn = (event: Event, cookie?: string, endpoint = DEVICE) => post(event, "", { endpoint, ...KEYS }, cookie);
const isOn = async (event: Event, cookie?: string) => (await (await post(event, "/status", { endpoint: DEVICE }, cookie)).json<{ isOn: boolean }>()).isOn;
const devices = async () => (await env.DB.prepare("SELECT event_id, guest_id, endpoint, icon FROM guest_push_subscriptions ORDER BY id").all()).results;

// Moves the sign-up back, as if it happened half an hour ago.
const signedUpEarlier = () => env.DB.prepare("UPDATE guest_push_subscriptions SET created_at = created_at - ?1, notified_at = notified_at - ?1").bind(30 * MINUTE).run();

let service = vi.spyOn(globalThis, "fetch");

function stubPushService(status = 201): void {
  service = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status }));
}

async function eventWithDevice(changes: Record<string, string | number> = {}): Promise<Event> {
  const event = await makeEvent(changes);
  expect((await turnOn(event)).status).toBe(204);
  await signedUpEarlier();
  service.mockClear();
  return event;
}

async function sentNow(now = Date.now()): Promise<number> {
  service.mockClear();
  await notifyGuests(env, now);
  return service.mock.calls.length;
}

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM guest_push_subscriptions"), env.DB.prepare("DELETE FROM push_subscriptions")]);
  stubPushService();
});
afterEach(() => vi.restoreAllMocks());

describe("a guest turning notifications on and off", () => {
  it("saves the device once it has been reached, says it is on, and forgets it when turned off", async () => {
    const event = await makeEvent();
    expect(await isOn(event)).toBe(false);
    expect((await turnOn(event)).status).toBe(204);
    expect((await turnOn(event)).status).toBe(204);
    expect(await devices()).toEqual([{ event_id: event.id, guest_id: ME, endpoint: DEVICE, icon: "/icon-180.png" }]);
    expect(await isOn(event)).toBe(true);
    expect((await post(event, "/off", { endpoint: DEVICE })).status).toBe(204);
    expect(await devices()).toEqual([]);
  });

  it("saves nothing for a visitor who never opened the page, a bad address or a device that can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const event = await makeEvent();
    for (const path of ["", "/status"]) expect((await post(event, path, { endpoint: DEVICE, ...KEYS }, "")).status, path).toBe(403);
    expect((await turnOn(event, undefined, "https://evil.example/x")).status).toBe(400);
    expect((await post(event, "/off", {})).status).toBe(400);
    expect(service).not.toHaveBeenCalled();
    stubPushService(500);
    expect((await turnOn(event)).status).toBe(502);
    expect(await devices()).toEqual([]);
  });

  it("is offered to guests under Your name, but not to the host or when guests never see each other's photos", async () => {
    const event = await makeEvent();
    const page = async (cookie = "guest_name=Dee") => (await exports.default.fetch(`${ORIGIN}/e/${event.token}`, { headers: { cookie } })).text();
    expect(await page()).toContain('id="notify-me"');
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("guest-push"));
    const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(tokenHash, HOST, Date.now() + 60 * MINUTE).run();
    expect(await page("session=guest-push")).not.toContain('id="notify-me"');
    await change(event, { reveal_mode: "never" });
    expect(await page()).not.toContain('id="notify-me"');
  });
});

describe("what a guest is told", () => {
  it("is the event's name and a count, with a link back to the event", () => {
    const due = { eventName: "Ana’s wedding", shareToken: "ab", icon: null };
    expect(guestPhotosMessage({ ...due, photos: 1 })).toEqual({ title: "Ana’s wedding", body: "1 new photo", url: "/e/ab", tag: "event-ab", icon: null });
    expect(guestPhotosMessage({ ...due, photos: 12 }).body).toBe("12 new photos");
  });

  it("covers photos from other guests and the host, but never their own, waiting or held ones", async () => {
    const event = await eventWithDevice();
    await addPhoto(event, { guest: ME });
    const shared = await addPhoto(event);
    await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(shared, ME).run();
    await addPhoto(event, { approved: 0 });
    await addPhoto(event, { held: 1 });
    await addPhoto(event, { at: Date.now() - 45 * MINUTE });
    expect(await sentNow()).toBe(0);
    await addPhoto(event, { guest: null });
    expect(await sentNow()).toBe(1);
  });

  it("comes at most once an hour after the first", async () => {
    const event = await eventWithDevice();
    const now = Date.now();
    await addPhoto(event);
    expect(await sentNow(now)).toBe(1);
    await addPhoto(event, { at: now + 5 * MINUTE });
    expect(await sentNow(now + 55 * MINUTE)).toBe(0);
    expect(await sentNow(now + 61 * MINUTE)).toBe(1);
    expect(await sentNow(now + 200 * MINUTE)).toBe(0);
  });

  it("includes a photo approved or released long after it was added", async () => {
    const event = await eventWithDevice();
    const old = { at: Date.now() - 300 * MINUTE };
    const later = Date.now() + 5 * MINUTE;
    const reset = () => env.DB.prepare("UPDATE guest_push_subscriptions SET notified_at = created_at").run();
    const one = await addPhoto(event, { ...old, approved: 0 });
    expect(await sentNow(later)).toBe(0);
    await approvePhoto(env, event.id, one);
    expect(await sentNow(later)).toBe(1);
    await env.DB.prepare("DELETE FROM photos WHERE event_id = ?").bind(event.id).run();
    await reset();
    await addPhoto(event, { ...old, approved: 0 });
    await approveAll(env, event.id, "all");
    expect(await sentNow(later)).toBe(1);
    await env.DB.prepare("DELETE FROM photos WHERE event_id = ?").bind(event.id).run();
    await reset();
    await releaseHeld(env, await addPhoto(event, { ...old, held: 1 }), event.id);
    expect(await sentNow(later)).toBe(1);
  });

  it("counts a photo approved just before a run once", async () => {
    const event = await eventWithDevice();
    const now = Date.now();
    const photo = await addPhoto(event, { approved: 0 });
    await approvePhoto(env, event.id, photo);
    const sent = [await sentNow(now), await sentNow(now + 5 * MINUTE), await sentNow(now + 70 * MINUTE)];
    expect(sent).toEqual([0, 1, 0]);
  });

  it("waits for the surprise reveal", async () => {
    const now = Date.now();
    const event = await eventWithDevice({ reveal_mode: "at", reveal_at: now + 60 * MINUTE });
    await addPhoto(event);
    expect(await sentNow(now)).toBe(0);
    expect(await sentNow(now + 61 * MINUTE)).toBe(1);
  });
});

describe("a guest who can no longer open the event", () => {
  it("hears nothing once the link changes or the event expires", async () => {
    const event = await eventWithDevice();
    await addPhoto(event);
    await change(event, { share_token: "9".repeat(32) });
    expect(await sentNow()).toBe(0);
    await change(event, { share_token: event.token, expires_at: Date.now() - 1000 });
    expect(await sentNow()).toBe(0);
    await change(event, { expires_at: Date.now() + 60 * MINUTE });
    expect(await sentNow()).toBe(1);
  });

  it("hears nothing after a new password until they enter it", async () => {
    const event = await eventWithDevice();
    await addPhoto(event);
    await change(event, { password_hash: await hashPassword("open-sesame", "salt"), password_salt: "salt", password_version: 1 });
    expect((await post(event, "/status", { endpoint: DEVICE })).status).toBe(401);
    expect(await sentNow()).toBe(0);
    const entered = await exports.default.fetch(`${ORIGIN}/e/${event.token}/password`, { method: "POST", body: new URLSearchParams({ password: "open-sesame" }), redirect: "manual" });
    const access = entered.headers.get("set-cookie")!.split(";")[0]!;
    expect(await isOn(event, `guest_id_${event.token}=${ME}; ${access}`)).toBe(true);
    expect(await sentNow()).toBe(1);
  });

  it("hears nothing from an invite-only event without a live invite", async () => {
    const event = await eventWithDevice();
    await addPhoto(event);
    await change(event, { invite_only: 1 });
    expect(await sentNow()).toBe(0);
    const invite = "5".repeat(32);
    await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'me@example.com', ?, 0)").bind(event.id, invite).run();
    expect(await isOn(event, `guest_id_${event.token}=${ME}; invite=${invite}`)).toBe(true);
    await env.DB.prepare("DELETE FROM invites WHERE token = ?").bind(invite).run();
    expect(await sentNow()).toBe(0);
    await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'me@example.com', ?, 0)").bind(event.id, invite).run();
    expect(await sentNow()).toBe(1);
  });
});

describe("the five-minute job", () => {
  it("forgets a guest's device the push service no longer knows, and keeps one that failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const event = await eventWithDevice();
    await addPhoto(event);
    stubPushService(500);
    expect(await sentNow()).toBe(1);
    expect(await devices()).toHaveLength(1);
    stubPushService(410);
    expect(await sentNow()).toBe(1);
    expect(await devices()).toEqual([]);
  });

  it("sends to hosts first and stops at 40 devices", async () => {
    const event = await makeEvent();
    const at = Date.now() - 30 * MINUTE;
    const statements = Array.from({ length: 45 }, (_, i) =>
      env.DB.prepare("INSERT INTO guest_push_subscriptions (event_id, guest_id, share_token, password_version, endpoint, p256dh, auth, created_at, notified_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)")
        .bind(event.id, ME, event.token, `${DEVICE}-${i}`, KEYS.p256dh, KEYS.auth, at, at),
    );
    await env.DB.batch(statements);
    await env.DB.prepare("INSERT INTO push_subscriptions (event_id, email, endpoint, p256dh, auth, created_at, notified_at) VALUES (?, ?, 'https://fcm.googleapis.com/host', ?, ?, ?, ?)").bind(event.id, HOST, KEYS.p256dh, KEYS.auth, at, at).run();
    await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, 0)").bind(event.id, ANN).run();
    await addPhoto(event);
    await notifyEveryone(env);
    expect(service).toHaveBeenCalledTimes(40);
    expect(service.mock.calls[0]![0]).toBe("https://fcm.googleapis.com/host");
    await notifyEveryone(env);
    expect(service).toHaveBeenCalledTimes(46);
  });

  it("counts the videos among the photos others added", async () => {
    const event = await eventWithDevice();
    const clip = await addPhoto(event);
    await addPhoto(event);
    await env.DB.prepare("UPDATE photos SET duration_ms = 9000 WHERE id = ?").bind(clip).run();
    const [due] = await dueGuestNotifications(env, Date.now(), Date.now(), Date.now(), 10);
    expect(due).toMatchObject({ photos: 2, clips: 1 });
    expect(guestPhotosMessage(due!).body).toBe("2 new photos and videos");
  });

  it("finds new photos by index, not by reading every photo in the event", async () => {
    const plans: string[] = [];
    const db = new Proxy(env.DB, { get: (target, name) => (name === "prepare" ? (sql: string) => (plans.push(sql), target.prepare(sql)) : Reflect.get(target, name)) });
    await notifyGuests({ ...env, DB: db });
    const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${plans[0]}`).bind(0, 0, 0, 0, 0).all<{ detail: string }>();
    const steps = plan.results.map(({ detail }) => detail).join("\n");
    expect(steps).toContain("photos_event_created (event_id=? AND created_at>? AND created_at<?)");
    expect(steps).toContain("photos_event_shared (event_id=? AND shared_at>? AND shared_at<?)");
  });
});

describe("a company's guests", () => {
  it("never get our icon", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Push Co', 0) RETURNING id").first<{ id: number }>();
    await env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos.pushco.example', ?, 1)").bind(site!.id).run();
    const event = await makeEvent({ site_id: site!.id });
    const res = await exports.default.fetch(`https://photos.pushco.example/e/${event.token}/notifications`, { method: "POST", headers: { cookie: `guest_id_${event.token}=${ME}` }, body: JSON.stringify({ endpoint: DEVICE, ...KEYS }) });
    expect(res.status).toBe(204);
    expect(await devices()).toMatchObject([{ event_id: event.id, icon: null }]);
  });
});
