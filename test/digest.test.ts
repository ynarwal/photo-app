import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDigests, runExpiry } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const HOURS_21 = 21 * 60 * 60 * 1000;

afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await env.DB.prepare("DELETE FROM digest_subscribers").run();
});

async function makeEvent(token: string, expiresAt?: number) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?, ?) RETURNING id",
  )
    .bind(token, Date.now() - 100 * DAY, expiresAt ?? Date.now() + 30 * DAY)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, createdAt: number, guestId = "someone-else") {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)")
    .bind(id, eventId, createdAt, guestId)
    .run();
  return id;
}

const subscribe = (token: string, email: unknown) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/digest`, { method: "POST", body: JSON.stringify({ email }), headers: { "content-type": "application/json" } });

const subscribers = (eventId: number) =>
  env.DB.prepare("SELECT email, token FROM digest_subscribers WHERE event_id = ?")
    .bind(eventId)
    .all<{ email: string; token: string }>()
    .then((r) => r.results);

function mockEmail(ok = true) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: ok ? 200 : 500 }));
}

describe("guest new-photos digest", () => {
  it("opts in with a valid email, once per address, and rejects bad ones", async () => {
    const token = "d1".repeat(16);
    const id = await makeEvent(token);
    expect((await subscribe(token, "Guest@Example.com")).status).toBe(204);
    expect((await subscribe(token, "guest@example.com")).status).toBe(204);
    expect((await subscribe(token, "nope")).status).toBe(400);
    expect((await subscribe("0".repeat(32), "a@example.com")).status).toBe(404);
    expect((await subscribers(id)).map((s) => s.email)).toEqual(["guest@example.com"]);
  });

  it("sends nothing without new photos, then one email with count, thumbnails, link and unsubscribe", async () => {
    const token = "d2".repeat(16);
    const id = await makeEvent(token);
    await subscribe(token, "g@example.com");
    const sent = mockEmail();
    const later = Date.now() + HOURS_21;
    await runDigests(env, later);
    expect(sent).not.toHaveBeenCalled();

    const photo = await addPhoto(id, Date.now() + 1000);
    await addPhoto(id, Date.now() + 2000);
    await runDigests(env, later);
    expect(sent).toHaveBeenCalledTimes(1);
    const mail = JSON.parse(String((sent.mock.calls[0]![1] as RequestInit).body));
    const sub = (await subscribers(id))[0]!;
    expect(mail.to).toBe("g@example.com");
    expect(mail.subject).toContain("2 photos");
    expect(mail.html).toContain("See them all");
    expect(mail.html).toContain(`/e/${token}/photos/${photo}/thumb`);
    expect(mail.text).toContain(`/e/${token}`);
    expect(mail.text).toContain(`/unsubscribe/${sub.token}`);
    expect(mail.headers["List-Unsubscribe"]).toMatch(new RegExp(`^<http://localhost:8787/unsubscribe/${sub.token}>$`));
    expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("says See it, not See them all, when there is one new photo", async () => {
    const token = "c7".repeat(16);
    const id = await makeEvent(token);
    await subscribe(token, "g@example.com");
    const sent = mockEmail();
    await addPhoto(id, Date.now() + 1000);
    await runDigests(env, Date.now() + HOURS_21);
    const mail = JSON.parse(String((sent.mock.calls[0]![1] as RequestInit).body));
    expect(mail.html).toContain("See it");
    expect(mail.html).not.toContain("See them all");
  });

  it("sends at most one email a day, and ignores the subscriber's own photos", async () => {
    const token = "d3".repeat(16);
    const id = await makeEvent(token);
    await subscribe(token, "g@example.com");
    await env.DB.prepare("UPDATE digest_subscribers SET guest_id = 'me' WHERE event_id = ?").bind(id).run();
    const sent = mockEmail();
    const t1 = Date.now() + HOURS_21;
    await addPhoto(id, Date.now() + 1000, "me");
    await runDigests(env, t1);
    expect(sent).not.toHaveBeenCalled();

    await addPhoto(id, Date.now() + 2000);
    await runDigests(env, t1);
    expect(sent).toHaveBeenCalledTimes(1);

    await addPhoto(id, t1 + 1000);
    await runDigests(env, t1 + 60 * 60 * 1000);
    expect(sent).toHaveBeenCalledTimes(1);
    await runDigests(env, t1 + HOURS_21);
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("retries later when the email fails", async () => {
    const token = "d4".repeat(16);
    const id = await makeEvent(token);
    await subscribe(token, "g@example.com");
    await addPhoto(id, Date.now() + 1000);
    const later = Date.now() + HOURS_21;
    const sent = mockEmail(false);
    await runDigests(env, later);
    sent.mockResolvedValue(new Response("{}"));
    await runDigests(env, later);
    expect(sent).toHaveBeenCalledTimes(2);
    await runDigests(env, later);
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("unsubscribes with one click, by GET or POST", async () => {
    const token = "d5".repeat(16);
    const id = await makeEvent(token);
    await subscribe(token, "a@example.com");
    await subscribe(token, "b@example.com");
    const [a, b] = await subscribers(id);
    expect((await exports.default.fetch(`${ORIGIN}/unsubscribe/${a!.token}`)).status).toBe(200);
    expect((await exports.default.fetch(`${ORIGIN}/unsubscribe/${b!.token}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" })).status).toBe(200);
    expect(await subscribers(id)).toEqual([]);
  });

  it("deletes the addresses when the event expires", async () => {
    const id = await makeEvent("d6".repeat(16), Date.now() - 1000);
    const keep = await makeEvent("d7".repeat(16));
    await subscribe("d6".repeat(16), "a@example.com");
    await subscribe("d7".repeat(16), "b@example.com");
    mockEmail();
    await runExpiry(env);
    expect(await subscribers(id)).toEqual([]);
    expect(await subscribers(keep)).toHaveLength(1);
  });

  it("drops subscribers when the host revokes the link, so the new link is never mailed", async () => {
    const token = "d8".repeat(16);
    const id = await makeEvent(token);
    await subscribe(token, "a@example.com");
    await addPhoto(id, Date.now() + 1000);
    const sessionToken = "digest-revoke-session";
    const hashed = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionToken));
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'h@example.com', ?)")
      .bind(Array.from(new Uint8Array(hashed), (b) => b.toString(16).padStart(2, "0")).join(""), Date.now() + 3600_000)
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/revoke`, {
      method: "POST",
      headers: { cookie: `session=${sessionToken}` },
      redirect: "manual",
    });
    expect(res.status).toBe(303);
    expect(await subscribers(id)).toEqual([]);
    const sent = mockEmail();
    await runDigests(env, Date.now() + HOURS_21);
    expect(sent).not.toHaveBeenCalled();
  });
});

const encode = (text: string) => [...text].map((ch) => `%${ch.charCodeAt(0).toString(16)}`).join("");

async function addSubscriber(eventId: number, token: string) {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, 'keep@example.com', NULL, ?, ?, ?)")
    .bind(eventId, token, Date.now(), Date.now())
    .run();
}

describe("the unsubscribe link", () => {
  it("shows the same page for a well-formed token nobody holds", async () => {
    for (const method of ["GET", "POST"]) {
      const res = await exports.default.fetch(`${ORIGIN}/unsubscribe/${"0".repeat(32)}`, { method });
      expect(res.status, method).toBe(200);
      expect(await res.text(), method).toContain("You’re unsubscribed");
    }
  });

  it("404s HEAD, other methods, a trailing slash and malformed or encoded tokens, and keeps the subscriber", async () => {
    const id = await makeEvent("d9".repeat(16));
    const token = "ab".repeat(16);
    await addSubscriber(id, token);
    const head = await exports.default.fetch(`${ORIGIN}/unsubscribe/${token}`, { method: "HEAD" });
    expect(head.status).toBe(404);
    expect(await head.text()).toBe("");
    for (const method of ["PUT", "DELETE", "PATCH"]) {
      expect((await exports.default.fetch(`${ORIGIN}/unsubscribe/${token}`, { method })).status, method).toBe(404);
    }
    const paths = [
      `/unsubscribe/${token}/`,
      `/unsubscribe/${token.toUpperCase()}`,
      `/unsubscribe/${token.slice(1)}`,
      `/unsubscribe/${token}0`,
      `/unsubscribe/${encode(token)}`,
      `/unsubscribe/%61${token.slice(1)}`,
      `/${encode("unsubscribe")}/${token}`,
    ];
    for (const path of paths) {
      for (const method of ["GET", "POST"]) {
        expect((await exports.default.fetch(`${ORIGIN}${path}`, { method })).status, `${method} ${path}`).toBe(404);
      }
    }
    expect((await subscribers(id)).map((s) => s.token)).toEqual([token]);
  });
});
