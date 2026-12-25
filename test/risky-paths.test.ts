import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const OWNER_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "22222222-2222-2222-2222-222222222222";

afterEach(() => vi.restoreAllMocks());

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent(token: string, name = "Party", host = "risky@example.com", extra: Record<string, unknown> = {}) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, '2026-06-01', ?, ?, ?) RETURNING id",
  )
    .bind(host, name, token, Date.now(), extra.expires_at ?? Date.now() + 90 * DAY)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, id: string, fields: { guest?: string; type?: string; at?: number; approved?: number; guestId?: string | null; blob?: boolean } = {}) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, guest_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, eventId, fields.guest ?? "Ann", fields.type ?? "image/jpeg", fields.at ?? Date.now(), fields.approved ?? 1, fields.guestId ?? null)
    .run();
  if (fields.blob === false) return;
  await env.PHOTOS.put(`events/${eventId}/${id}/original`, `orig-${id}`);
  await env.PHOTOS.put(`events/${eventId}/${id}/thumb`, `thumb-${id}`);
}

const get = (path: string, cookie = "") => exports.default.fetch(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {}, redirect: "manual" });

describe("pending photo access", () => {
  it("shows an unapproved photo only to its uploader and the host", async () => {
    const t = "a0".repeat(16);
    const id = await makeEvent(t, "Party", "pend@example.com");
    const photo = "aaaaaaaa-1111-1111-1111-111111111111";
    await addPhoto(id, photo, { approved: 0, guestId: OWNER_ID });
    const host = await signIn("pend@example.com", "tok-pend");
    const stranger = await signIn("stranger@example.com", "tok-stranger");
    const path = `/e/${t}/photos/${photo}/thumb`;

    expect((await get(path, `guest_name=Ann; guest_id_${t}=${OWNER_ID}`)).status).toBe(200);
    expect((await get(path, host)).status).toBe(200);
    expect((await get(path, `guest_name=Bob; guest_id_${t}=${OTHER_ID}`)).status).toBe(404);
    expect((await get(path, "guest_name=Bob")).status).toBe(404);
    expect((await get(path, `guest_name=Bob; ${stranger}`)).status).toBe(404);
    expect((await get(path, `guest_name=Bob; guest_id_${t}=not-an-id`)).status).toBe(404);
    expect((await get(path)).status).toBe(404);
  });

  it("does not serve a photo through another event’s link", async () => {
    const a = "a1".repeat(16);
    const b = "b1".repeat(16);
    const idA = await makeEvent(a);
    await makeEvent(b);
    const photo = "aaaaaaaa-2222-2222-2222-222222222222";
    await addPhoto(idA, photo);
    expect((await get(`/e/${b}/photos/${photo}/thumb`)).status).toBe(404);
    expect((await get(`/e/${a}/photos/${photo}/thumb`)).status).toBe(200);
  });
});

describe("photo files", () => {
  it("sends the right type, caching and download name", async () => {
    const t = "a2".repeat(16);
    const id = await makeEvent(t, "Ana & Bo's Party");
    const photo = "aaaaaaaa-3333-3333-3333-333333333333";
    await addPhoto(id, photo, { type: "image/png" });

    const thumb = await get(`/e/${t}/photos/${photo}/thumb`);
    expect(thumb.headers.get("content-type")).toBe("image/jpeg");
    expect(thumb.headers.get("content-disposition")).toBeNull();
    expect(await thumb.text()).toBe(`thumb-${photo}`);
    expect(thumb.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(thumb.headers.get("x-content-type-options")).toBe("nosniff");

    const original = await get(`/e/${t}/photos/${photo}/original`);
    expect(original.headers.get("content-type")).toBe("image/png");
    expect(original.headers.get("content-disposition")).toBeNull();
    expect(await original.text()).toBe(`orig-${photo}`);

    const download = await get(`/e/${t}/photos/${photo}/original?download`);
    expect(download.headers.get("content-disposition")).toBe("attachment; filename=\"ana-bo-s-party-aaaaaaaa.png\"; filename*=UTF-8''ana-bo-s-party-aaaaaaaa.png");
    expect(download.headers.get("content-type")).toBe("image/png");

    const thumbDownload = await get(`/e/${t}/photos/${photo}/thumb?download`);
    expect(thumbDownload.headers.get("content-disposition")).toBeNull();
  });

  it("falls back to a plain name and jpg for odd events and types", async () => {
    const t = "a3".repeat(16);
    const id = await makeEvent(t, "***");
    const photo = "aaaaaaaa-4444-4444-4444-444444444444";
    await addPhoto(id, photo, { type: "image/x-odd" });
    const download = await get(`/e/${t}/photos/${photo}/original?download`);
    expect(download.headers.get("content-disposition")).toBe("attachment; filename=\"photo-aaaaaaaa.jpg\"; filename*=UTF-8''photo-aaaaaaaa.jpg");

    const long = "b3".repeat(16);
    const longId = await makeEvent(long, `--${"x".repeat(60)}--`);
    const other = "aaaaaaaa-5555-5555-5555-555555555555";
    await addPhoto(longId, other);
    const res = await get(`/e/${long}/photos/${other}/original?download`);
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${"x".repeat(40)}-aaaaaaaa.jpg"; filename*=UTF-8''${"x".repeat(40)}-aaaaaaaa.jpg`);
  });

  it("is 404 when the file is missing from storage", async () => {
    const t = "a4".repeat(16);
    const id = await makeEvent(t);
    const photo = "aaaaaaaa-6666-6666-6666-666666666666";
    await addPhoto(id, photo, { blob: false });
    expect((await get(`/e/${t}/photos/${photo}/thumb`)).status).toBe(404);
  });
});

function zipNames(buf: Uint8Array): string[] {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const len = v.getUint16(p + 28, true);
    names.push(new TextDecoder().decode(buf.subarray(p + 46, p + 46 + len)));
    p += 46 + len;
  }
  return names;
}

describe("zip contents", () => {
  const AT = Date.UTC(2026, 2, 5, 14, 7, 9);

  it("names files by uploader, time and photo, and the archive by event", async () => {
    const t = "c1".repeat(16);
    const id = await makeEvent(t, "  --Ana & Bo--  ");
    await addPhoto(id, "01234567-0000-0000-0000-000000000001", { guest: "Zoë Ünal", type: "image/png", at: AT });
    await addPhoto(id, "89abcdef-0000-0000-0000-000000000002", { guest: "!!!", type: "image/x-odd", at: AT + 1000 });
    await addPhoto(id, "deadbeef-0000-0000-0000-000000000003", { guest: "-Cy-", type: "image/webp", at: AT + 2000, blob: false });
    await addPhoto(id, "cafebabe-0000-0000-0000-000000000004", { guest: "Pending", at: AT + 3000, approved: 0 });
    const res = await get(`/e/${t}/photos.zip`);
    expect(res.headers.get("content-disposition")).toBe("attachment; filename=\"ana-bo.zip\"; filename*=UTF-8''ana-bo.zip");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(zipNames(new Uint8Array(await res.arrayBuffer()))).toEqual([
      "zoë-ünal-20260305T140709-01234567.png",
      "guest-20260305T140710-89abcdef.jpg",
    ]);
  });

  it("falls back to 'event' and cuts long guest names", async () => {
    const t = "c2".repeat(16);
    const id = await makeEvent(t, "***");
    await addPhoto(id, "01234567-0000-0000-0000-000000000005", { guest: "g".repeat(60), at: AT });
    const res = await get(`/e/${t}/photos.zip`);
    expect(res.headers.get("content-disposition")).toBe("attachment; filename=\"event.zip\"; filename*=UTF-8''event.zip");
    expect(zipNames(new Uint8Array(await res.arrayBuffer()))).toEqual([`${"g".repeat(40)}-20260305T140709-01234567.jpg`]);
  });

  it("accepts exactly 50 selected ids, ignores blanks and repeats, and explains refusals", async () => {
    const t = "c3".repeat(16);
    const id = await makeEvent(t);
    const photo = "01234567-0000-0000-0000-000000000006";
    await addPhoto(id, photo, { at: AT });
    const fifty = [photo, ...Array.from({ length: 49 }, (_, i) => `x${i}`)].join(",");
    const ok = await get(`/e/${t}/photos.zip?ids=${fifty}`);
    expect(ok.status).toBe(200);
    expect(zipNames(new Uint8Array(await ok.arrayBuffer()))).toHaveLength(1);

    const repeated = await get(`/e/${t}/photos.zip?ids=,${photo},,${photo},`);
    expect(zipNames(new Uint8Array(await repeated.arrayBuffer()))).toHaveLength(1);

    const empty = await get(`/e/${t}/photos.zip?ids=,,`);
    expect(empty.status).toBe(400);
    expect(await empty.text()).toBe("Select between 1 and 50 photos.");
    const tooMany = await get(`/e/${t}/photos.zip?ids=${Array.from({ length: 51 }, (_, i) => `x${i}`).join(",")}`);
    expect(tooMany.status).toBe(400);
  });
});

async function lockedEvent(token: string, password: string) {
  const cookie = await signIn("lock@example.com", `tok-${token}`);
  const id = await makeEvent(token, "Locked", "lock@example.com");
  await exports.default.fetch(`${ORIGIN}/host/events/${id}/password`, {
    method: "POST",
    headers: { cookie },
    body: new URLSearchParams({ protect: "1", password }),
    redirect: "manual",
  });
  return { id, cookie };
}

describe("password gate responses", () => {
  it("prompts on the event page and refuses everything else with a plain 401", async () => {
    const t = "d1".repeat(16);
    await lockedEvent(t, "secret-pw");
    const page = await get(`/e/${t}`);
    expect(page.status).toBe(401);
    const text = await page.text();
    expect(text).toContain("This event is password protected. Ask the host for it.");
    expect(text).toContain(`action="/e/${t}/password"`);
    expect(text).not.toContain('role="alert"');

    const photos = await get(`/e/${t}/photos`);
    expect(photos.status).toBe(401);
    expect(await photos.text()).toBe("Password required.");
    expect(photos.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const post = await exports.default.fetch(`${ORIGIN}/e/${t}`, { method: "POST", body: new URLSearchParams({ name: "x" }) });
    expect(post.status).toBe(401);
    expect(await post.text()).toBe("Password required.");
  });

  it("lets the install manifest through and the host in without the password", async () => {
    const t = "d2".repeat(16);
    const { cookie } = await lockedEvent(t, "secret-pw");
    expect((await get(`/e/${t}/manifest.webmanifest`)).status).toBe(200);
    expect((await get(`/e/${t}`, `${cookie}; guest_name=Host`)).status).toBe(200);
  });

  it("answers wrong passwords with a message and sets a scoped cookie for right ones", async () => {
    const t = "d3".repeat(16);
    await lockedEvent(t, "secret-pw");
    const send = (password: string | null, method = "POST") =>
      exports.default.fetch(`${ORIGIN}/e/${t}/password`, {
        method,
        headers: { "cf-connecting-ip": "7.7.7.7" },
        body: password === null ? null : new URLSearchParams({ password }),
        redirect: "manual",
      });
    expect((await send(null, "GET")).status).toBe(404);
    const wrong = await send("nope");
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain("That password is wrong. Try again.");
    const missing = await exports.default.fetch(`${ORIGIN}/e/${t}/password`, { method: "POST", headers: { "content-type": "text/plain" }, body: "junk" });
    expect(missing.status).toBe(401);

    const right = await send("secret-pw");
    expect(right.status).toBe(303);
    expect(right.headers.get("location")).toBe(`/e/${t}`);
    const cookie = right.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^event_access=[0-9a-f]{64}; Path=/e/${t}; Max-Age=${30 * 24 * 60 * 60}; HttpOnly; Secure; SameSite=Lax$`));
    expect((await get(`/e/${t}`, `guest_name=Ann; ${cookie.split(";")[0]}`)).status).toBe(200);
  });

  it("explains the lockout and expires old attempts", async () => {
    const t = "d4".repeat(16);
    const { id } = await lockedEvent(t, "secret-pw");
    await env.DB.prepare("INSERT INTO password_attempts (event_id, ip, attempted_at) VALUES (?, '8.8.8.8', ?)").bind(id, Date.now() - 16 * 60_000).run();
    const enter = (ip: string) =>
      exports.default.fetch(`${ORIGIN}/e/${t}/password`, { method: "POST", headers: { "cf-connecting-ip": ip }, body: new URLSearchParams({ password: "bad" }) });
    expect((await enter("8.8.8.8")).status).toBe(401);
    for (let i = 0; i < 9; i++) await enter("8.8.8.8");
    const locked = await enter("8.8.8.8");
    expect(locked.status).toBe(429);
    expect(await locked.text()).toContain("Too many wrong passwords. Try again in a few minutes.");
    expect((await enter("9.9.9.9")).status).toBe(401);
  });

  it("sends a link to an open event that has no password straight to it", async () => {
    const t = "d5".repeat(16);
    await makeEvent(t);
    const res = await exports.default.fetch(`${ORIGIN}/e/${t}/password`, { method: "POST", body: new URLSearchParams({ password: "x" }), redirect: "manual" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/e/${t}`);
    const none = await exports.default.fetch(`${ORIGIN}/e/${"e".repeat(32)}/password`, { method: "POST", body: new URLSearchParams({ password: "x" }) });
    expect(none.status).toBe(404);
  });
});

describe("login", () => {
  const post = (email: string | null) =>
    exports.default.fetch(`${ORIGIN}/login`, { method: "POST", body: new URLSearchParams(email === null ? {} : { email }) });

  it("rejects blank and malformed emails without sending anything", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    for (const email of [null, "", "   ", "nobody", "a@b", "a b@c.d"]) {
      const res = await post(email);
      expect(res.status).toBe(400);
      expect(await res.text()).toContain("Please enter a valid email address.");
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("reports a failed send and sends the documented message", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status: 500 }));
    const res = await post("fail@example.com");
    expect(res.status).toBe(502);
    const page = await res.text();
    expect(page).toContain("We couldn’t send the email. Please try again.");
    expect(page).toContain('<meta name="viewport"');
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init!.method).toBe("POST");
    const headers = init!.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer test-key");
    expect(headers["content-type"]).toBe("application/json");
    const sent = JSON.parse(String(init!.body));
    expect(sent.subject).toBe("Your everyone.camera sign-in code");
    expect(sent.html).toContain(">Your sign-in code, valid for 15 minutes</div>");
    expect(sent.text).toContain("It works once and expires in 15 minutes.");
    expect(sent.text).toContain("If you didn’t ask for this, you can ignore this email.");
    expect(sent.text).toContain(`${ORIGIN}/login/verify?token=`);
  });

  it("shows the sign-in form text", async () => {
    const page = await (await get("/login")).text();
    expect(page).toContain("We’ll email you a link to manage your events.");
    expect(page).toContain('action="/login"');
    expect(page).toContain('name="email"');
    expect(page).toContain("Email me a sign-in link");
  });

  it("verifies a link once, with a 15 minute life and a 30 day session", async () => {
    const issue = async (email: string) => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
      await post(email);
      const link = JSON.parse(String(spy.mock.calls[0]![1]!.body)).text.match(/https:\/\/\S+/)[0] as string;
      spy.mockRestore();
      return link;
    };
    const link = await issue("once@example.com");
    const token = new URL(link).searchParams.get("token")!;
    const row = await env.DB.prepare("SELECT expires_at FROM login_tokens WHERE token_hash = ?").bind(await hash(token)).first<{ expires_at: number }>();
    expect(Math.abs(row!.expires_at - (Date.now() + 15 * 60_000))).toBeLessThan(5000);

    const first = await openSignInLink(link);
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toBe("/host");
    expect(first.headers.get("set-cookie")).toMatch(/^session=[0-9a-f]+; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
    const session = first.headers.get("set-cookie")!.split(";")[0]!.slice("session=".length);
    const stored = await env.DB.prepare("SELECT email, expires_at FROM sessions WHERE token_hash = ?").bind(await hash(session)).first<{ email: string; expires_at: number }>();
    expect(stored!.email).toBe("once@example.com");
    expect(Math.abs(stored!.expires_at - (Date.now() + 30 * DAY))).toBeLessThan(5000);

    const again = await openSignInLink(link);
    expect(again.status).toBe(400);
    const againPage = await again.text();
    expect(againPage).toContain("This link is invalid, expired or already used.");
    expect(againPage).toContain('<meta name="viewport"');
    expect(againPage).toContain('<body class="host signin">');

    const late = await issue("late@example.com");
    await env.DB.prepare("UPDATE login_tokens SET expires_at = ? WHERE email = 'late@example.com'").bind(Date.now() - 1).run();
    expect((await openSignInLink(late)).status).toBe(400);
    expect((await get("/login/verify")).status).toBe(400);
  });

  it("ignores expired sessions and cookies that merely contain the name", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash("old-tok"), "old@example.com", Date.now() - 1).run();
    expect((await get("/host", "session=old-tok")).status).toBe(302);
    await signIn("fine@example.com", "good-tok");
    expect((await get("/host", "other=1; session=good-tok")).status).toBe(200);
    expect((await get("/host", "xsession=good-tok")).status).toBe(302);
    expect((await get("/host", "session=")).status).toBe(302);
  });
});

describe("expiry cleanup", () => {
  it("removes an expired event with everything attached and leaves live ones", async () => {
    const dead = await makeEvent("f1".repeat(16), "Dead", "exp@example.com", { expires_at: Date.now() - 1000 });
    const live = await makeEvent("f2".repeat(16), "Live", "exp@example.com");
    const deadPhoto = "ffffffff-0000-0000-0000-000000000001";
    const livePhoto = "ffffffff-0000-0000-0000-000000000002";
    await addPhoto(dead, deadPhoto);
    await addPhoto(live, livePhoto);
    await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'a', 'hi', 1), (?, 'a', 'hi', 1)").bind(deadPhoto, livePhoto).run();
    await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'a', 1), (?, 'a', 1)").bind(deadPhoto, livePhoto).run();
    await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'x', 1), (?, 'x', 1)").bind(dead, live).run();
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'a@b.c', 't1', 1, 1), (?, 'a@b.c', 't2', 1, 1)").bind(dead, live).run();
    await env.DB.prepare("INSERT INTO password_attempts (event_id, ip, attempted_at) VALUES (?, 'i', ?), (?, 'i', ?)").bind(dead, Date.now(), live, Date.now()).run();

    await runExpiry(env);

    const count = async (table: string, where: string, id: number | string) =>
      (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where} = ?`).bind(id).first<{ n: number }>())!.n;
    expect(await count("events", "id", dead)).toBe(0);
    expect(await count("photos", "event_id", dead)).toBe(0);
    expect(await count("comments", "photo_id", deadPhoto)).toBe(0);
    expect(await count("likes", "photo_id", deadPhoto)).toBe(0);
    expect(await count("albums", "event_id", dead)).toBe(0);
    expect(await count("digest_subscribers", "event_id", dead)).toBe(0);
    expect(await count("password_attempts", "event_id", dead)).toBe(0);
    expect((await env.PHOTOS.list({ prefix: `events/${dead}/` })).objects).toHaveLength(0);

    expect(await count("events", "id", live)).toBe(1);
    expect(await count("photos", "event_id", live)).toBe(1);
    expect(await count("comments", "photo_id", livePhoto)).toBe(1);
    expect(await count("likes", "photo_id", livePhoto)).toBe(1);
    expect(await count("albums", "event_id", live)).toBe(1);
    expect(await count("digest_subscribers", "event_id", live)).toBe(1);
    expect(await count("password_attempts", "event_id", live)).toBe(1);
    expect((await env.PHOTOS.list({ prefix: `events/${live}/` })).objects).toHaveLength(2);
  });

  it("keeps password attempts for exactly 15 minutes", async () => {
    const id = await makeEvent("f3".repeat(16));
    const now = Date.now();
    await env.DB.prepare("INSERT INTO password_attempts (event_id, ip, attempted_at) VALUES (?, 'old', ?), (?, 'edge', ?), (?, 'new', ?)")
      .bind(id, now - 15 * 60_000 - 1, id, now - 15 * 60_000, id, now - 15 * 60_000 + 1)
      .run();
    await runExpiry(env, now);
    const left = (await env.DB.prepare("SELECT ip FROM password_attempts WHERE event_id = ? ORDER BY ip").bind(id).all<{ ip: string }>()).results.map((r) => r.ip);
    expect(left).toEqual(["new"]);
  });
});
