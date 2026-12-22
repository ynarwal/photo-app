import { dueNotifications } from "../src/features/notifications/queries";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { notifyHosts, photosMessage } from "../src/features/notifications/notify";
import { fromBase64Url, readPushKey, toBase64Url } from "../src/features/notifications/keys";
import { encrypt } from "../src/features/notifications/push";
import { parseEndpoint, parseSubscription } from "../src/features/notifications/subscription";

const ORIGIN = "https://example.com";
const MINUTE = 60 * 1000;
const HOST = "push-host@example.com";
const OTHER = "push-other@example.com";
const DEVICE = "https://fcm.googleapis.com/fcm/send/device-1";
// The example in RFC 8291, appendix A.
const RFC = {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  serverPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  serverPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const KEYS = { p256dh: RFC.p256dh, auth: RFC.auth };

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
const hash = async (text: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

async function signIn(email: string): Promise<string> {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(email), email, Date.now() + 60 * MINUTE).run();
  return `session=${email}`;
}

async function makeEvent(email = HOST): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Ana’s wedding', '2099-01-01', ?, ?, 'free') RETURNING id")
    .bind(email, crypto.randomUUID().replace(/-/g, ""), Date.now() - 60 * MINUTE)
    .first<{ id: number }>();
  return row!.id;
}

async function addDevice(eventId: number, { email = HOST, endpoint = DEVICE, notifiedAt = Date.now() - 30 * MINUTE } = {}): Promise<void> {
  await env.DB.prepare("INSERT INTO push_subscriptions (event_id, email, endpoint, p256dh, auth, created_at, notified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(eventId, email, endpoint, KEYS.p256dh, KEYS.auth, notifiedAt, notifiedAt)
    .run();
}

async function addPhotos(eventId: number, count: number, { guest = "guest-1", approved = 1, at = Date.now() - 5 * MINUTE } = {}): Promise<void> {
  const isGuest = guest !== "the-host";
  if (isGuest) await env.DB.prepare("INSERT OR IGNORE INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, guest, at).run();
  for (let i = 0; i < count; i++) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, approved) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?)")
      .bind(crypto.randomUUID(), eventId, at, guest, approved)
      .run();
  }
}

const devices = async () => (await env.DB.prepare("SELECT event_id, email, endpoint FROM push_subscriptions ORDER BY id").all()).results;

function stubPushService(status = 201) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status }));
}

async function post(eventId: number, path: string, body: unknown, email = HOST): Promise<Response> {
  const cookie = await signIn(email);
  return exports.default.fetch(`${ORIGIN}/host/events/${eventId}/notifications${path}`, { method: "POST", headers: { cookie }, body: JSON.stringify(body) });
}

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM push_subscriptions").run();
});
afterEach(() => vi.restoreAllMocks());

describe("a push message", () => {
  it("is encrypted exactly as the example in RFC 8291", async () => {
    const point = fromBase64Url(RFC.serverPublic);
    const jwk = { kty: "EC", crv: "P-256", x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)) };
    const P256 = { name: "ECDH", namedCurve: "P-256" };
    const serverKeys = {
      publicKey: await crypto.subtle.importKey("jwk", jwk, P256, true, []),
      privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: RFC.serverPrivate }, P256, true, ["deriveBits"]),
    };
    const body = await encrypt("When I grow up, I want to be a watermelon", { endpoint: DEVICE, ...KEYS }, serverKeys, fromBase64Url(RFC.salt));
    expect(toBase64Url(body)).toBe(RFC.body);
  });

  it("is signed for the push service with the site's key", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    await addDevice(id);
    await addPhotos(id, 1);
    await notifyHosts(env);
    const [url, init] = service.mock.calls[0]!;
    expect(url).toBe(DEVICE);
    const headers = new Headers(init!.headers);
    expect(headers.get("content-encoding")).toBe("aes128gcm");
    const [, header, claims, signature, publicKey] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(headers.get("authorization")!)!;
    expect(publicKey).toBe((await readPushKey(env))!.publicKey);
    const verifyKey = await crypto.subtle.importKey("raw", fromBase64Url(publicKey!), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const signed = new TextEncoder().encode(`${header}.${claims}`);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, fromBase64Url(signature!), signed)).toBe(true);
    const { aud, exp, sub } = JSON.parse(new TextDecoder().decode(fromBase64Url(claims!)));
    expect(aud).toBe("https://fcm.googleapis.com");
    expect(sub).toMatch(/^mailto:/);
    const lastsMs = exp * 1000 - Date.now();
    expect(lastsMs).toBeGreaterThan(0);
    expect(lastsMs).toBeLessThan(24 * 60 * MINUTE);
  });

  it("counts the videos among the photos that arrived", async () => {
    const event = { eventId: 7, eventName: "Ana’s wedding", waiting: 0 };
    expect(photosMessage({ ...event, photos: 1, clips: 1 }).body).toBe("1 new video");
    expect(photosMessage({ ...event, photos: 5, clips: 2 }).body).toBe("5 new photos and videos");

    const id = await makeEvent();
    await addDevice(id);
    await addPhotos(id, 2);
    await env.DB.prepare("UPDATE photos SET duration_ms = 9000 WHERE id = (SELECT id FROM photos WHERE event_id = ? LIMIT 1)").bind(id).run();
    const due = await dueNotifications(env, Date.now(), Date.now(), 10);
    expect(due.find((device) => device.eventId === id)).toMatchObject({ photos: 2, clips: 1 });
  });

  it("says how many photos arrived and how many wait for approval", () => {
    const event = { eventId: 7, eventName: "Ana’s wedding" };
    expect(photosMessage({ ...event, photos: 1, waiting: 0 })).toEqual({ title: "Ana’s wedding", body: "1 new photo", url: "/host/events/7", tag: "event-7" });
    expect(photosMessage({ ...event, photos: 12, waiting: 3 }).body).toBe("12 new photos, 3 to approve");
  });
});

describe("a subscription", () => {
  it("is accepted only at a browser maker's push service", () => {
    for (const ok of [DEVICE, "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-by3p.notify.windows.com/w/?token=x"]) {
      expect(parseEndpoint(ok), ok).toBe(ok);
    }
    const refused = ["https://evil.example/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x", "https://evilnotify.windows.com/x", "http://a.notify.windows.com/x", "https://a.notify.windows.com:8443/x", "nonsense", null];
    for (const bad of refused) expect(parseEndpoint(bad), String(bad)).toBeNull();
  });

  it("needs a real browser key and secret", async () => {
    expect(await parseSubscription({ endpoint: DEVICE, ...KEYS })).toEqual({ endpoint: DEVICE, ...KEYS });
    for (const bad of [{ p256dh: "AAAA" }, { p256dh: "!" }, { auth: "AAAA" }, { auth: 1 }, { endpoint: "https://evil.example/x" }]) {
      expect(await parseSubscription({ endpoint: DEVICE, ...KEYS, ...bad }), JSON.stringify(bad)).toBeNull();
    }
    expect(await parseSubscription(null)).toBeNull();
  });
});

describe("turning notifications on and off", () => {
  it("saves a device once it has been reached, says it is on, and forgets it when turned off", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    const device = { endpoint: DEVICE };
    const publicKey = (await readPushKey(env))!.publicKey;
    expect(await (await post(id, "/status", { endpoint: null })).json()).toEqual({ publicKey, isOn: false });
    expect((await post(id, "", { ...device, ...KEYS })).status).toBe(204);
    expect((await post(id, "", { ...device, ...KEYS })).status).toBe(204);
    expect(service).toHaveBeenCalledTimes(2);
    expect(await devices()).toEqual([{ event_id: id, email: HOST, endpoint: DEVICE }]);
    expect(await (await post(id, "/status", device)).json()).toEqual({ publicKey, isOn: true });
    expect((await post(id, "/off", device)).status).toBe(204);
    expect(await devices()).toEqual([]);
  });

  it("saves nothing for a device that can't be reached or an address elsewhere", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const service = stubPushService(500);
    const id = await makeEvent();
    expect((await post(id, "", { endpoint: DEVICE, ...KEYS })).status).toBe(502);
    expect(service).toHaveBeenCalledTimes(1);
    expect((await post(id, "", { endpoint: "https://evil.example/x", ...KEYS })).status).toBe(400);
    expect((await post(id, "/off", {})).status).toBe(400);
    expect(service).toHaveBeenCalledTimes(1);
    expect(await devices()).toEqual([]);
  });

  it("is refused on another host's event", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    await addDevice(id);
    for (const path of ["", "/status", "/off"]) expect((await post(id, path, { endpoint: DEVICE, ...KEYS }, OTHER)).status, path).toBe(404);
    expect(service).not.toHaveBeenCalled();
    expect(await devices()).toHaveLength(1);
  });

  it("shows its row on the Settings page, but not when only the host adds photos", async () => {
    const id = await makeEvent();
    const settings = async () => (await exports.default.fetch(`${ORIGIN}/host/events/${id}/settings`, { headers: { cookie: await signIn(HOST) } })).text();
    expect(await settings()).toContain('id="notifications-row"');
    await env.DB.prepare("UPDATE events SET just_me = 1 WHERE id = ?").bind(id).run();
    expect(await settings()).not.toContain('id="notifications-row"');
  });
});

describe("the five-minute job", () => {
  it("sends one notification for 12 photos, then none until more arrive", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    await addDevice(id);
    await addPhotos(id, 12);
    await notifyHosts(env);
    await notifyHosts(env);
    expect(service).toHaveBeenCalledTimes(1);
    await addPhotos(id, 1, { at: Date.now() });
    await notifyHosts(env, Date.now() + 5 * MINUTE);
    expect(service).toHaveBeenCalledTimes(2);
  });

  it("leaves a photo from the last minute for the next run, so none is missed", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    await addDevice(id);
    const now = Date.now();
    await addPhotos(id, 1, { at: now - 10_000 });
    await notifyHosts(env, now);
    expect(service).not.toHaveBeenCalled();
    await notifyHosts(env, now + 5 * MINUTE);
    expect(service).toHaveBeenCalledTimes(1);
  });

  it.each(["free", "before_pricing"])("stays quiet about the host's own photos and photos from before it was turned on, on a %s event", async (plan) => {
    const service = stubPushService();
    const id = await makeEvent();
    await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();
    await addDevice(id);
    await addPhotos(id, 2, { guest: "the-host" });
    await addPhotos(id, 2, { at: Date.now() - 40 * MINUTE });
    await notifyHosts(env);
    expect(service).not.toHaveBeenCalled();
  });

  it("tries a failed send again, and forgets a device the push service no longer knows", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await makeEvent();
    await addDevice(id);
    await addPhotos(id, 1);
    const service = stubPushService(500);
    await notifyHosts(env);
    await notifyHosts(env);
    expect(service).toHaveBeenCalledTimes(2);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network lost"));
    await notifyHosts(env);
    expect(await devices()).toHaveLength(1);
    expect(errors).toHaveBeenLastCalledWith("push to fcm.googleapis.com failed: network lost");
    expect(errors.mock.calls.flat().join()).not.toContain("device-1");
    stubPushService(410);
    await notifyHosts(env);
    expect(await devices()).toEqual([]);
  });

  it("tells only people who can still manage a live event", async () => {
    const service = stubPushService();
    const notTheirs = await makeEvent();
    await addDevice(notTheirs, { email: OTHER });
    const expired = await makeEvent();
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, expired).run();
    await addDevice(expired);
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Push Co', 0) RETURNING id").first<{ id: number }>();
    await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 0)").bind(site!.id, OTHER).run();
    const company = await makeEvent();
    await env.DB.prepare("UPDATE events SET site_id = ? WHERE id = ?").bind(site!.id, company).run();
    await addDevice(company, { endpoint: `${DEVICE}-former-member` });
    await addDevice(company, { endpoint: `${DEVICE}-member`, email: OTHER });
    for (const id of [notTheirs, expired, company]) await addPhotos(id, 1);
    await notifyHosts(env);
    expect(service.mock.calls.map(([url]) => url)).toEqual([`${DEVICE}-member`]);
  });

  it("does nothing without a signing key", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    await addDevice(id);
    await addPhotos(id, 1);
    const { VAPID_PRIVATE_KEY: _key, ...withoutKey } = env;
    await notifyHosts(withoutKey);
    expect(service).not.toHaveBeenCalled();
    await expect(notifyHosts({ ...env, VAPID_PRIVATE_KEY: "{}" })).rejects.toThrow("VAPID_PRIVATE_KEY is not a private P-256 key");
  });

  it("runs on its own schedule, without the nightly jobs", async () => {
    const service = stubPushService();
    const id = await makeEvent();
    await addDevice(id);
    await addPhotos(id, 1);
    await env.DB.prepare("DELETE FROM job_runs").run();
    const run = (cron: string) => worker.scheduled({ cron, scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController, env);
    await run("*/5 * * * *");
    expect(service.mock.calls.map(([url]) => url)).toEqual([DEVICE]);
    expect(await env.DB.prepare("SELECT * FROM job_runs").first()).toBeNull();
  });
});

it("says notifications are off on a device that never turned them on, even when another one did", async () => {
  const id = await makeEvent();
  await addDevice(id);
  const isOn = async (endpoint: string) => ((await (await post(id, "/status", { endpoint })).json()) as { isOn: boolean }).isOn;
  expect(await isOn(DEVICE)).toBe(true);
  expect(await isOn("https://fcm.googleapis.com/fcm/send/device-2")).toBe(false);
});
