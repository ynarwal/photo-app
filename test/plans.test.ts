import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { runExpiry } from "../src/index";

const ORIGIN = "https://example.com";
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
let count = 0;

async function hash(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = `tok-plans-${++count}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function createEvent(email: string) {
  const host = await signIn(email);
  const created = await exports.default.fetch(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: host, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Plan party", date: "2026-08-01" }),
  });
  expect(created.status).toBe(303);
  const row = await env.DB.prepare("SELECT id, share_token FROM events WHERE host_email = ?").bind(email).first<{ id: number; share_token: string }>();
  return { id: row!.id, token: row!.share_token, host };
}

function guest(token: string, name: string) {
  return `guest_name=${name}; guest_id_${token}=${crypto.randomUUID()}`;
}

function upload(token: string, cookie: string, bytes = new Uint8Array(10 + ++count)) {
  const body = new FormData();
  body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([new Uint8Array(5)], "t.jpg", { type: "image/jpeg" }));
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
}

function postNote(token: string, cookie: string) {
  return exports.default.fetch(`${ORIGIN}/e/${token}/guestbook`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ body: "Congratulations!" }),
  });
}

async function planText(id: number, host: string) {
  const body = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
  return /<span class="guest-count">([^<]*)<\/span>/.exec(body)![1];
}

describe("event plans", () => {
  it("starts a new event on the free plan with 0 guests", async () => {
    const { id, host } = await createEvent("plans-new@example.com");
    const row = await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<{ plan: string }>();
    expect(row!.plan).toBe("free");
    expect(await planText(id, host)).toBe("Free · 0 of 10 guests");
  });

  it("counts each guest who adds photos once, and not guests who only look or the host", async () => {
    const { id, token, host } = await createEvent("plans-count@example.com");
    const ann = guest(token, "Ann");
    expect((await upload(token, ann)).status).toBe(201);
    expect((await upload(token, ann)).status).toBe(201);
    expect((await upload(token, guest(token, "Bob"))).status).toBe(201);
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: guest(token, "Cat") } })).status).toBe(200);
    expect((await upload(token, host)).status).toBe(201);
    expect((await postNote(token, host)).status).toBe(201);
    expect(await planText(id, host)).toBe("Free · 2 of 10 guests");
  });

  it("counts a guest who gives the cookie it was handed on a first upload only once", async () => {
    const { id, token, host } = await createEvent("plans-cookie@example.com");
    const first = await upload(token, "guest_name=Dee");
    const idCookie = first.headers.get("set-cookie")!.split(";")[0]!;
    expect((await upload(token, `guest_name=Dee; ${idCookie}`)).status).toBe(201);
    expect(await planText(id, host)).toBe("Free · 1 of 10 guests");
  });

  it("counts a guest who adds a photo the event already has", async () => {
    const { id, token, host } = await createEvent("plans-known@example.com");
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);
    expect((await upload(token, host, bytes)).status).toBe(201);
    const sha = await hash(String.fromCharCode(...bytes));
    const claimed = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/known`, {
      method: "POST",
      headers: { cookie: guest(token, "Eve"), "content-type": "application/json" },
      body: JSON.stringify({ hash: sha }),
    });
    expect(((await claimed.json()) as { known: boolean }).known).toBe(true);
    expect(await planText(id, host)).toBe("Free · 1 of 10 guests");
  });

  it("counts a guest who only leaves a guestbook note or a voice message", async () => {
    const { id, token, host } = await createEvent("plans-guestbook@example.com");
    const note = await postNote(token, "guest_name=Fay");
    expect(note.status).toBe(201);
    expect(note.headers.get("set-cookie")).toContain(`guest_id_${token}=`);
    const voice = await exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/voice?duration=5`, {
      method: "POST",
      headers: { cookie: guest(token, "Gus"), "content-type": "audio/webm" },
      body: WEBM,
    });
    expect(voice.status).toBe(201);
    expect(await planText(id, host)).toBe("Free · 2 of 10 guests");
  });

  it("shows an event made before pricing with its plain count and no limit", async () => {
    const email = "plans-old@example.com";
    const host = await signIn(email);
    const token = crypto.randomUUID().replace(/-/g, "");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Old party', '2026-06-01', ?, ?, ?) RETURNING id, plan",
    )
      .bind(email, token, Date.now(), Date.now() + 86400_000)
      .first<{ id: number; plan: string }>();
    expect(row!.plan).toBe("before_pricing");
    expect((await upload(token, guest(token, "Hal"))).status).toBe(201);
    expect(await planText(row!.id, host)).toBe("Made before pricing · 1 guest");
  });

  it("forgets counted guests when the event expires", async () => {
    const { id, token } = await createEvent("plans-expiry@example.com");
    expect((await upload(token, guest(token, "Ivy"))).status).toBe(201);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    await runExpiry(env);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM event_guests WHERE event_id = ?").bind(id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });
});
