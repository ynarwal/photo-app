import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { findEvent, isPreloadedOpen, preloadOpenEvent, takePreloadedPhoto } from "../src/core/queries";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const MISSING_PHOTO = "33333333-3333-3333-3333-333333333333";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(host: string, token: string, name = "Party") {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, name, "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function lockEvent(host: string, token: string, password: string) {
  const id = await makeEvent(host, token);
  const session = `tok-${token}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(session), host, Date.now() + 3600_000)
    .run();
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/password`, {
    method: "POST",
    headers: { cookie: `session=${session}` },
    body: new URLSearchParams({ protect: "1", password }),
    redirect: "manual",
  });
  expect(res.status).toBe(303);
}

const enter = (token: string, password: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/password`, {
    method: "POST",
    headers: { "cf-connecting-ip": "7.7.7.7" },
    body: new URLSearchParams({ password }),
    redirect: "manual",
  });

const upload = (token: string, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", headers: { cookie }, body: "" });

describe("event access edges", () => {
  it("never looks up a link that isn't a well-formed share token", async () => {
    const badToken = "Z".repeat(32);
    await makeEvent("edge1@example.com", badToken);
    expect(await findEvent(badToken, env)).toBeNull();
    expect((await exports.default.fetch(`${ORIGIN}/e/${badToken}`)).status).toBe(404);
  });

  it("preloads an open event once, then reads it fresh", async () => {
    const t = "c1".repeat(16);
    const id = await makeEvent("edge2@example.com", t, "Before");
    const requestEnv = await preloadOpenEvent(env, new Request(`${ORIGIN}/e/${t}`), `/e/${t}`);
    expect(isPreloadedOpen(requestEnv, t)).toBe(true);
    await env.DB.prepare("UPDATE events SET name = ? WHERE id = ?").bind("After", id).run();
    expect((await findEvent(t, requestEnv))!.name).toBe("Before");
    expect(isPreloadedOpen(requestEnv, t)).toBe(false);
    expect((await findEvent(t, requestEnv))!.name).toBe("After");
  });

  it("preloads no photo for a photo id outside the event", async () => {
    const t = "c2".repeat(16);
    await makeEvent("edge3@example.com", t);
    const path = `/e/${t}/photos/${MISSING_PHOTO}/thumb`;
    const requestEnv = await preloadOpenEvent(env, new Request(`${ORIGIN}${path}`), path);
    expect(isPreloadedOpen(requestEnv, t)).toBe(true);
    expect(takePreloadedPhoto(requestEnv, MISSING_PHOTO)).toBeNull();
    expect((await exports.default.fetch(`${ORIGIN}${path}`)).status).toBe(404);
  });

  it("treats a blank or garbled name cookie as no name", async () => {
    const t = "c3".repeat(16);
    await makeEvent("edge4@example.com", t);
    expect((await upload(t, "guest_name=%20%20")).status).toBe(403);
    expect((await upload(t, "guest_name=%E0%A4%A")).status).toBe(403);
  });

  it("gives a new guest id when the guest id cookie is malformed", async () => {
    const t = "c4".repeat(16);
    await makeEvent("edge5@example.com", t);
    const setCookie = (cookie: string) =>
      exports.default.fetch(`${ORIGIN}/e/${t}`, { headers: { cookie } }).then((res) => res.headers.get("set-cookie") ?? "");
    const fresh = await setCookie(`guest_id_${t}=not-a-guest-id`);
    expect(fresh).toMatch(new RegExp(`guest_id_${t}=[0-9a-f-]{36}\\.[0-9a-f]{64};`));
    expect(await setCookie(await signedGuestCookie(t, crypto.randomUUID()))).not.toContain(`guest_id_${t}=`);
  });

  it("serves a password-protected event's manifest without the password", async () => {
    const t = "c5".repeat(16);
    await lockEvent("edge6@example.com", t, "secret");
    expect((await exports.default.fetch(`${ORIGIN}/e/${t}`)).status).toBe(401);
    expect((await exports.default.fetch(`${ORIGIN}/e/${t}/manifest.webmanifest`)).status).toBe(200);
  });

  it("keeps an event locked when its password has no salt", async () => {
    const t = "c7".repeat(16);
    const id = await makeEvent("edge8@example.com", t);
    await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = NULL WHERE id = ?").bind(id).run();
    const requestEnv = await preloadOpenEvent(env, new Request(`${ORIGIN}/e/${t}`), `/e/${t}`);
    expect(isPreloadedOpen(requestEnv, t)).toBe(false);
    expect((await exports.default.fetch(`${ORIGIN}/e/${t}`)).status).toBe(401);
  });

  it("reads only as many password characters as the form allows", async () => {
    const t = "c6".repeat(16);
    const longest = "p".repeat(200);
    await lockEvent("edge7@example.com", t, longest);
    expect((await enter(t, `${longest}overflow`)).status).toBe(303);
    expect((await enter(t, longest.slice(1))).status).toBe(401);
  });
});
