import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { eventGate } from "../src/core/access";
import type { AppEnv } from "../src/core/feature";

const ORIGIN = "https://example.com";
const HOST = "gate-host@example.com";
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
let sessionCount = 0;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hostCookie() {
  const token = `tok-gate-${++sessionCount}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), HOST, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent(plan = "before_pricing") {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Gate party', '2026-06-01', ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), Date.now() + 90 * 86400_000, plan)
    .first<{ id: number }>();
  const message = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) VALUES (?, ?, 'Ann', 'audio/webm', 5, ?)")
    .bind(message, row!.id, Date.now())
    .run();
  await env.PHOTOS.put(`events/${row!.id}/guestbook/${message}`, WEBM);
  return { id: row!.id, token, message };
}

async function protect(id: number) {
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/password`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: await hostCookie(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ protect: "1", password: "open-sesame" }),
  });
  expect(res.status).toBe(303);
}

async function inviteOnly(id: number) {
  const invite = crypto.randomUUID().replace(/-/g, "");
  await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(id).run();
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'guest@example.com', ?, ?)").bind(id, invite, Date.now()).run();
  return `invite=${invite}`;
}

function call(method: string, path: string, cookie = "guest_name=Bob", init: RequestInit = {}) {
  const body = method === "POST" ? JSON.stringify({ body: "Hello" }) : null;
  return exports.default.fetch(`${ORIGIN}${path}`, { method, body, redirect: "manual", headers: { cookie, "content-type": "application/json" }, ...init });
}

function guestbookPaths(token: string, message: string) {
  return [
    ["GET", `/e/${token}/guestbook`],
    ["POST", `/e/${token}/guestbook`],
    ["GET", `/e/${token}/guestbook.zip`],
    ["POST", `/e/${token}/guestbook/voice?duration=5`],
    ["GET", `/e/${token}/guestbook/${message}/audio`],
    ["POST", `/e/${token}/guestbook/${message}/delete`],
  ];
}

const encode = (token: string) => [...token].map((ch) => `%${ch.charCodeAt(0).toString(16)}`).join("");

describe("the sample event", () => {
  it("answers its own paths, so the guestbook never sees the token demo", async () => {
    for (const [method, path] of guestbookPaths("demo", "aaaaaaaa-0000-0000-0000-000000000001")) {
      const res = await call(method!, path!);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.headers.get("content-type"), `${method} ${path}`).toBe("text/html; charset=utf-8");
    }
    expect((await call("GET", "/e/demo/photos.zip")).headers.get("content-type")).toBe("application/zip");
  });
});

describe("the event gate", () => {
  it("reads the token from the path as sent, so an encoded link never slips past the invite or password check", async () => {
    const invited = await makeEvent();
    await inviteOnly(invited.id);
    const locked = await makeEvent();
    await protect(locked.id);
    const open = await makeEvent();
    for (const event of [invited, locked, open]) {
      for (const [method, path] of guestbookPaths(encode(event.token), event.message)) {
        const res = await call(method!, path!, await hostCookie());
        expect(res.status, `${method} ${path}`).toBe(404);
      }
    }
    expect((await call("GET", `/e/${invited.token}/guestbook`)).status).toBe(404);
    expect((await call("GET", `/e/${locked.token}/guestbook`)).status).toBe(401);
    expect((await call("GET", `/e/${open.token}/guestbook`)).status).toBe(200);
  });

  it("answers 404 to an encoded path once the gates pass, as only the path as sent matched before", async () => {
    const open = await makeEvent();
    const host = await hostCookie();
    const paths = [`/e/${open.token}/%67uestbook`, `/e/${open.token}/guestbook%2Ezip`, `/e/${open.token}/guestbook/%${open.message.charCodeAt(0).toString(16)}${open.message.slice(1)}/audio`];
    for (const path of paths) {
      const res = await call("GET", path, host);
      expect(res.status, path).toBe(404);
    }
    expect((await call("POST", `/e/${open.token}/guestbook/v%6fice?duration=5`)).status).toBe(404);

    const locked = await makeEvent();
    await protect(locked.id);
    expect((await call("GET", `/e/${locked.token}/%67uestbook`)).status).toBe(401);
  });

  it("lets the invite check refuse before the password check", async () => {
    const { id, token } = await makeEvent();
    await protect(id);
    const invite = await inviteOnly(id);

    const uninvited = await call("GET", `/e/${token}/guestbook`);
    expect(uninvited.status).toBe(404);
    const invitedOnly = await call("GET", `/e/${token}/guestbook`, `guest_name=Bob; ${invite}`);
    expect(invitedOnly.status).toBe(401);
    expect(await invitedOnly.text()).toBe("Password required.");
    expect((await call("GET", `/e/${token}/guestbook`, await hostCookie())).status).toBe(200);
  });

  it("answers HEAD with 404 once the gates pass, as the routes only answer GET", async () => {
    const open = await makeEvent();
    const host = await hostCookie();
    for (const path of [`/e/${open.token}/guestbook`, `/e/${open.token}/guestbook.zip`, `/e/${open.token}/guestbook/${open.message}/audio`]) {
      const res = await call("HEAD", path, host);
      expect(res.status, path).toBe(404);
    }
    const ranged = await call("HEAD", `/e/${open.token}/guestbook/${open.message}/audio`, host, { headers: { cookie: host, range: "bytes=0-1" } });
    expect(ranged.status).toBe(404);

    const locked = await makeEvent();
    await protect(locked.id);
    expect((await call("HEAD", `/e/${locked.token}/guestbook`)).status).toBe(401);
  });

  it("can leave out the password check but keep the invite check, as the manifest needs", async () => {
    const routes = new Hono<AppEnv>();
    routes.get("/e/:token/name", eventGate({ password: false }), (c) => c.text(c.var.event.name));
    const fetchName = (token: string, cookie = "") => routes.request(`${ORIGIN}/e/${token}/name`, { headers: { cookie } }, env);

    const locked = await makeEvent();
    await protect(locked.id);
    const unlocked = await fetchName(locked.token);
    expect(unlocked.status).toBe(200);
    expect(await unlocked.text()).toBe("Gate party");

    const invited = await makeEvent();
    const invite = await inviteOnly(invited.id);
    expect((await fetchName(invited.token)).status).toBe(404);
    expect((await fetchName(invited.token, invite)).status).toBe(200);
  });
});

describe("the paid-plan check", () => {
  it("comes after the password check", async () => {
    const { id, token } = await makeEvent();
    await protect(id);
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(id).run();

    const guest = await call("POST", `/e/${token}/guestbook`);
    expect(guest.status).toBe(401);
    expect(await guest.text()).toBe("Password required.");
    const host = await call("POST", `/e/${token}/guestbook`, await hostCookie());
    expect(host.status).toBe(403);
    expect(await host.text()).toBe("This event has no guestbook.");
  });

  it("refuses only new notes and voice messages on a free event, before reading them", async () => {
    const { token, message } = await makeEvent("free");
    const host = await hostCookie();

    const nameless = await call("POST", `/e/${token}/guestbook`, "");
    expect(nameless.status).toBe(403);
    expect(await nameless.text()).toBe("This event has no guestbook.");
    const voice = await call("POST", `/e/${token}/guestbook/voice?duration=5`, "", { headers: { cookie: "guest_name=Bob", "content-type": "text/plain" } });
    expect(voice.status).toBe(403);
    expect(await voice.text()).toBe("This event has no guestbook.");

    const listed = await call("GET", `/e/${token}/guestbook`, host);
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({ messages: [{ id: message }] });
    expect((await call("GET", `/e/${token}/guestbook/${message}/audio`, host)).status).toBe(200);
    expect((await call("GET", `/e/${token}/guestbook.zip`, host)).status).toBe(200);
    const photosZip = await call("GET", `/e/${token}/photos.zip`, host);
    expect(new TextDecoder("latin1").decode(await photosZip.arrayBuffer())).toContain("guestbook/guestbook.txt");
    expect((await call("POST", `/e/${token}/guestbook/${message}/delete`, host)).status).toBe(204);
  });
});

function signUp(method: string, path: string, cookie = "guest_name=Bob") {
  const body = method === "POST" ? JSON.stringify({ email: "pin@example.com" }) : null;
  return call(method, path, cookie, { body });
}

async function subscriberCount(id: number) {
  const subscribers = await env.DB.prepare("SELECT email FROM digest_subscribers WHERE event_id = ?").bind(id).all();
  return subscribers.results.length;
}

describe("the digest sign-up behind the event gate", () => {
  it("takes an email by POST only, and 404s other methods and a trailing slash", async () => {
    const { id, token } = await makeEvent();
    for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
      expect((await signUp(method, `/e/${token}/digest`)).status, method).toBe(404);
    }
    const head = await signUp("HEAD", `/e/${token}/digest`);
    expect(head.status).toBe(404);
    expect(await head.text()).toBe("");
    expect((await signUp("POST", `/e/${token}/digest/`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
    expect((await signUp("POST", `/e/${token}/digest`)).status).toBe(204);
    expect(await subscriberCount(id)).toBe(1);
  });

  it("404s an unknown, malformed or encoded token, and an encoded path", async () => {
    const { id, token } = await makeEvent();
    const paths = [
      `/e/${"0".repeat(32)}/digest`,
      `/e/${token.toUpperCase()}/digest`,
      `/e/${token.slice(1)}/digest`,
      `/e/${token}0/digest`,
      "/e/not-a-token/digest",
      `/e/${encode(token)}/digest`,
      `/e/${token}/%64igest`,
    ];
    for (const path of paths) {
      expect((await signUp("POST", path)).status, path).toBe(404);
    }
    expect(await subscriberCount(id)).toBe(0);
  });

  it("asks for the password before looking at the method or path, and takes the email once the host is in", async () => {
    const { id, token } = await makeEvent();
    await protect(id);
    const refused = await signUp("POST", `/e/${token}/digest`);
    expect(refused.status).toBe(401);
    expect(await refused.text()).toBe("Password required.");
    for (const method of ["GET", "PUT", "HEAD"]) {
      expect((await signUp(method, `/e/${token}/digest`)).status, method).toBe(401);
    }
    expect((await signUp("POST", `/e/${token}/%64igest`)).status).toBe(401);
    expect((await signUp("POST", `/e/${token}/digest/`)).status).toBe(401);
    expect((await signUp("POST", `/e/${encode(token)}/digest`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
    expect((await signUp("POST", `/e/${token}/digest`, await hostCookie())).status).toBe(204);
    expect(await subscriberCount(id)).toBe(1);
  });

  it("404s an invite-only event without an invite, and takes the email with one", async () => {
    const { id, token } = await makeEvent();
    const invite = await inviteOnly(id);
    expect((await signUp("POST", `/e/${token}/digest`)).status).toBe(404);
    expect((await signUp("GET", `/e/${token}/digest`)).status).toBe(404);
    expect((await signUp("POST", `/e/${encode(token)}/digest`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
    expect((await signUp("POST", `/e/${token}/digest`, `guest_name=Bob; ${invite}`)).status).toBe(204);
    expect(await subscriberCount(id)).toBe(1);
  });

  it("404s an expired event", async () => {
    const { id, token } = await makeEvent();
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    expect((await signUp("POST", `/e/${token}/digest`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
  });
});
