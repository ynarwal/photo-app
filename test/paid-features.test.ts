import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";
import { TODAY } from "./today";

const ORIGIN = "https://example.com";
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
let count = 0;

async function hash(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = `tok-paid-${++count}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function createFreeEvent(email: string) {
  const host = await signIn(email);
  const created = await exports.default.fetch(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: host, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Free party", date: TODAY }),
  });
  expect(created.status).toBe(303);
  const row = await env.DB.prepare("SELECT id, share_token, plan FROM events WHERE host_email = ?").bind(email).first<{ id: number; share_token: string; plan: string }>();
  expect(row!.plan).toBe("free");
  return { id: row!.id, token: row!.share_token, host };
}

async function createOldEvent(email: string) {
  const host = await signIn(email);
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Old party', date('now'), ?, ?, ?) RETURNING id, plan",
  )
    .bind(email, token, Date.now(), Date.now() + 86400_000)
    .first<{ id: number; plan: string }>();
  expect(row!.plan).toBe("before_pricing");
  return { id: row!.id, token, host };
}

const get = (path: string, cookie = "guest_name=Ann") => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } });

const annCookie = async (token: string) => `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}`;

async function postNote(token: string, cookie?: string) {
  return exports.default.fetch(`${ORIGIN}/e/${token}/guestbook`, {
    method: "POST",
    headers: { cookie: cookie ?? (await annCookie(token)), "content-type": "application/json" },
    body: JSON.stringify({ body: "Congratulations!" }),
  });
}

async function postVoice(token: string) {
  return exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/voice?duration=5`, {
    method: "POST",
    headers: { cookie: await annCookie(token), "content-type": "audio/webm" },
    body: WEBM,
  });
}

async function upload(token: string) {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", 10 + ++count)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

const postJson = (path: string, body: unknown, cookie = "guest_name=Bob") =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });

const hostPost = (id: number, path: string, cookie: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}/${path}`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });

describe("paid features", () => {
  it("gives a new free event no guestbook and no slideshow", async () => {
    const { id, token, host } = await createFreeEvent("paid-free@example.com");
    const page = await (await get(`/e/${token}`)).text();
    expect(page).not.toContain('id="guestbook-tab"');
    expect((await postNote(token)).status).toBe(403);
    expect((await postNote(token, host)).status).toBe(403);
    expect((await postVoice(token)).status).toBe(403);
    expect((await get(`/e/${token}/slideshow`)).status).toBe(404);
    expect((await get(`/e/${token}/slideshow`, host)).status).toBe(404);
    expect((await get(`/e/${token}/slideshow/photos`)).status).toBe(200);

    const hostPage = await (await get(`/host/events/${id}`, host)).text();
    expect(hostPage).not.toContain('id="slideshow-open"');
    expect(hostPage).not.toContain('id="slideshow-sheet"');
    expect(hostPage).toMatch(/id="paid-features"[^]*Slideshow and guestbook[^]*Paid plan/);
    expect(hostPage).toContain('<button type="button" class="secondary action paid-only" data-sheet="upgrade-sheet" id="paid-features">');
    expect(hostPage).toContain('<dialog id="upgrade-sheet"');
    expect(hostPage).toContain('data-item="kit"');
    expect(hostPage).not.toContain('data-item="slideshow"');
  });

  it("keeps the slideshow and guestbook for an event made before pricing", async () => {
    const { id, token, host } = await createOldEvent("paid-old@example.com");
    const page = await (await get(`/e/${token}`)).text();
    expect(page).toContain('id="guestbook-tab"');
    expect((await postNote(token)).status).toBe(201);
    expect((await postVoice(token)).status).toBe(201);
    expect((await get(`/e/${token}/slideshow`)).status).toBe(200);

    const hostPage = await (await get(`/host/events/${id}`, host)).text();
    expect(hostPage).toContain('id="slideshow-open"');
    expect(hostPage).toContain('id="slideshow-sheet"');
    expect(hostPage).not.toContain('id="paid-features"');
  });

  it("gives a paid event the slideshow and guestbook", async () => {
    const { id, token } = await createFreeEvent("paid-paid@example.com");
    await env.DB.prepare("UPDATE events SET plan = 'guests_50' WHERE id = ?").bind(id).run();
    expect((await get(`/e/${token}`).then((r) => r.text()))).toContain('id="guestbook-tab"');
    expect((await postNote(token)).status).toBe(201);
    expect((await get(`/e/${token}/slideshow`)).status).toBe(200);
  });

  it("refuses host controls on a free event, and guests see photos straight away with just the link", async () => {
    const { id, token, host } = await createFreeEvent("paid-controls-free@example.com");
    expect((await hostPost(id, "approval", host, { approval: "1" })).status).toBe(403);
    expect((await hostPost(id, "password", host, { protect: "1", password: "secret" })).status).toBe(403);
    expect((await hostPost(id, "invite-only", host, { invite_only: "1" })).status).toBe(403);
    expect((await hostPost(id, "reveal", host, { reveal: "never" })).status).toBe(403);
    expect((await hostPost(id, "reveal", host, { reveal: "at", reveal_at: String(Date.now() + 86400_000) })).status).toBe(403);
    expect((await hostPost(id, "reveal", host, { reveal: "now" })).status).toBe(303);
    expect((await hostPost(id, "approval", host, {})).status).toBe(303);
    expect((await hostPost(id, "password", host, {})).status).toBe(303);
    expect((await hostPost(id, "invite-only", host, {})).status).toBe(303);
    const row = await env.DB.prepare("SELECT approval_required, password_hash, invite_only, reveal_mode FROM events WHERE id = ?").bind(id).first();
    expect(row).toEqual({ approval_required: 0, password_hash: null, invite_only: 0, reveal_mode: "now" });

    const uploaded = await upload(token);
    expect(uploaded.status).toBe(201);
    const { id: photo } = (await uploaded.json()) as { id: string };
    expect(await (await get(`/e/${token}`, "guest_name=Bob")).text()).toContain(photo);
    expect((await get(`/e/${token}/photos/${photo}/thumb`, "guest_name=Bob")).status).toBe(200);

    const hostPage = await (await get(`/host/events/${id}/settings`, host)).text();
    for (const sheet of ["join-sheet", "reveal-sheet", "approval-sheet"]) {
      expect(hostPage, sheet).not.toContain(`data-sheet="${sheet}"`);
      expect(hostPage, sheet).not.toContain(`id="${sheet}"`);
    }
    expect(hostPage).toMatch(/id="paid-host-controls"[^]*Approval, password, invite-only and reveal[^]*Paid plan/);
    expect(hostPage).toContain('<button type="button" class="secondary setting-row paid-only" data-sheet="upgrade-sheet" id="paid-host-controls">');
    expect(hostPage).toContain('<dialog id="upgrade-sheet"');
  });

  it("lets the host of an event made before pricing turn each control on and off, and keeps ones already on working", async () => {
    const { id, token, host } = await createOldEvent("paid-controls-old@example.com");
    await env.DB.prepare("UPDATE events SET approval_required = 1 WHERE id = ?").bind(id).run();
    const pending = (await (await upload(token)).json()) as { pending: boolean };
    expect(pending.pending).toBe(true);

    const controls = (await (await get(`/host/events/${id}/settings`, host)).text());
    for (const sheet of ["join-sheet", "reveal-sheet", "approval-sheet"]) expect(controls, sheet).toContain(`id="${sheet}"`);
    expect(controls).not.toContain('id="paid-host-controls"');

    const read = () => env.DB.prepare("SELECT approval_required, password_hash IS NOT NULL AS locked, invite_only, reveal_mode FROM events WHERE id = ?").bind(id).first();
    expect((await hostPost(id, "approval", host, {})).status).toBe(303);
    expect((await hostPost(id, "approval", host, { approval: "1" })).status).toBe(303);
    expect((await hostPost(id, "password", host, { protect: "1", password: "secret" })).status).toBe(303);
    expect((await hostPost(id, "invite-only", host, { invite_only: "1" })).status).toBe(303);
    expect((await hostPost(id, "reveal", host, { reveal: "never" })).status).toBe(303);
    expect(await read()).toEqual({ approval_required: 1, locked: 1, invite_only: 1, reveal_mode: "never" });

    expect((await hostPost(id, "approval", host, {})).status).toBe(303);
    expect((await hostPost(id, "password", host, {})).status).toBe(303);
    expect((await hostPost(id, "invite-only", host, {})).status).toBe(303);
    expect((await hostPost(id, "reveal", host, { reveal: "now" })).status).toBe(303);
    expect(await read()).toEqual({ approval_required: 0, locked: 0, invite_only: 0, reveal_mode: "now" });
  });

  it("lets the host of a paid event turn on host controls", async () => {
    const { id, host } = await createFreeEvent("paid-controls-paid@example.com");
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    expect((await hostPost(id, "approval", host, { approval: "1" })).status).toBe(303);
    expect((await hostPost(id, "reveal", host, { reveal: "never" })).status).toBe(303);
    expect((await hostPost(id, "invite-only", host, { invite_only: "1" })).status).toBe(303);
    expect((await hostPost(id, "password", host, { protect: "1", password: "secret" })).status).toBe(303);
  });

  it("keeps the core on a free event: uploads, likes, comments, albums, downloads and the zip", async () => {
    const { token, host } = await createFreeEvent("paid-core@example.com");
    const uploaded = await upload(token);
    expect(uploaded.status).toBe(201);
    const { id: photo } = (await uploaded.json()) as { id: string };
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${photo}/like`, { method: "POST", headers: { cookie: "guest_name=Bob" } })).ok).toBe(true);
    const bob = `guest_name=Bob; ${await signedGuestCookie(token, crypto.randomUUID())}`;
    expect((await postJson(`/e/${token}/photos/${photo}/comments`, { body: "Lovely" }, bob)).status).toBe(201);
    expect((await postJson(`/e/${token}/albums`, { name: "Ceremony" }, host)).status).toBe(201);
    expect((await get(`/e/${token}/photos/${photo}/original`)).status).toBe(200);
    const zip = await get(`/e/${token}/photos.zip`);
    expect(zip.status).toBe(200);
    expect(zip.headers.get("content-type")).toBe("application/zip");
    expect((await zip.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });
});
