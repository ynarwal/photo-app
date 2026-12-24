import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyEveryone } from "../src/features/notifications/notify";

const MINUTE = 60 * 1000;
const RUN = 40;
const HOST = "turns-host@example.com";
const KEYS = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
const PUSH = "https://fcm.googleapis.com/";

let eventId = 0;
let shareToken = "";
let told: string[] = [];
let errors = vi.spyOn(console, "error");

beforeEach(async () => {
  await env.DB.batch(["guest_push_subscriptions", "push_subscriptions", "photos", "event_guests"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  shareToken = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Ana’s wedding', '2099-01-01', ?, ?, 'free') RETURNING id")
    .bind(HOST, shareToken, Date.now() - 600 * MINUTE)
    .first<number>("id");
  eventId = id!;
  await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, 'ann', 0)").bind(eventId).run();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, 'ann')").bind(crypto.randomUUID(), eventId, Date.now() - 5 * MINUTE).run();
  told = [];
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

// Phones named "refuses-…" answer every notification with an error.
function stubPushService(): void {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const phone = String(url).slice(PUSH.length);
    if (phone.startsWith("refuses-")) return new Response(null, { status: 403 });
    told.push(phone);
    return new Response(null, { status: 201 });
  });
}

const minutesAgo = (minutes: number) => Date.now() - minutes * MINUTE;

function addHostPhones(names: string[], since: number): Promise<unknown> {
  const insert = env.DB.prepare("INSERT INTO push_subscriptions (event_id, email, endpoint, p256dh, auth, created_at, notified_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  return env.DB.batch(names.map((name) => insert.bind(eventId, HOST, PUSH + name, KEYS.p256dh, KEYS.auth, since, since)));
}

function addGuestPhones(names: string[], since: number): Promise<unknown> {
  const insert = env.DB.prepare("INSERT INTO guest_push_subscriptions (event_id, guest_id, share_token, password_version, endpoint, p256dh, auth, created_at, notified_at) VALUES (?, 'me', ?, 0, ?, ?, ?, ?, ?)");
  return env.DB.batch(names.map((name) => insert.bind(eventId, shareToken, PUSH + name, KEYS.p256dh, KEYS.auth, since, since)));
}

const refusing = (count: number) => Array.from({ length: count }, (_, i) => `refuses-${i}`);

// The real database, except that statements starting this way throw.
function dbWhereFails(start: string): Env {
  const db = new Proxy(env.DB, {
    get: (target, name) => {
      if (name !== "prepare") return Reflect.get(target, name).bind(target);
      return (sql: string) => {
        if (sql.startsWith(start)) throw new Error("D1 is busy");
        return target.prepare(sql);
      };
    },
  });
  return { ...env, DB: db };
}

describe("phones that refuse every notification", () => {
  beforeEach(stubPushService);

  it("don't keep the other hosts and guests from being told", async () => {
    await addHostPhones(refusing(RUN), minutesAgo(60));
    await addHostPhones(["host"], minutesAgo(30));
    await addGuestPhones(["guest"], minutesAgo(30));
    await notifyEveryone(env);
    await notifyEveryone(env);
    expect(told).toEqual(["host", "guest"]);
  });

  it("don't keep the other guests from being told", async () => {
    await addGuestPhones(refusing(RUN), minutesAgo(60));
    await addGuestPhones(["guest"], minutesAgo(30));
    await notifyEveryone(env);
    await notifyEveryone(env);
    expect(told).toEqual(["guest"]);
  });

  it("take turns when more of them wait than one run can try", async () => {
    await addHostPhones(refusing(RUN + 5), minutesAgo(60));
    const sends = vi.mocked(globalThis.fetch);
    await notifyEveryone(env, Date.now() - MINUTE);
    await notifyEveryone(env);
    expect(new Set(sends.mock.calls.map(([url]) => url)).size).toBe(RUN + 5);
  });

  it("still hear about every photo they missed, and go back in line once one gets through", async () => {
    const phone = () => env.DB.prepare("SELECT failed_at, notified_at FROM push_subscriptions").first();
    const since = minutesAgo(60);
    await addHostPhones(refusing(1), since);
    const now = Date.now();
    await notifyEveryone(env, now);
    expect(await phone()).toEqual({ failed_at: now, notified_at: since });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 201 }));
    await notifyEveryone(env, now);
    expect(await phone()).toEqual({ failed_at: null, notified_at: now - MINUTE });
  });
});

describe("a run that hits an error", () => {
  beforeEach(async () => {
    stubPushService();
    await addHostPhones(["host"], minutesAgo(30));
    await addGuestPhones(["guest"], minutesAgo(30));
  });

  it("still tells guests when the hosts can't be read, and ends in an error", async () => {
    const error: unknown = await notifyEveryone(dbWhereFails("SELECT s.id")).catch((thrown: unknown) => thrown);
    expect(told).toEqual(["guest"]);
    expect(String(error)).toContain("D1 is busy");
  });

  it("still tells guests when a host's phone can't be marked as told, and ends in an error", async () => {
    const error: unknown = await notifyEveryone(dbWhereFails("UPDATE push_subscriptions")).catch((thrown: unknown) => thrown);
    expect(told).toEqual(["host", "guest"]);
    expect(String(error)).toContain("D1 is busy");
    expect(errors).toHaveBeenCalledWith("notification failed: D1 is busy");
  });
});
