import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2026-06-01";
const MORNING_AFTER = Date.parse(EVENT_DATE) + 1.5 * DAY;
const RECAP_TIME = Date.parse(EVENT_DATE) + 4 * DAY;
const PLUM = "#6d2f7a";
const COBALT = "#1f4fd8";
const CARD_STARTS_WITH_HEADING = 'border:1px solid #e4e4e4;border-radius:3px;"><tr><td style="padding:24px 24px 0 24px;';
const NAME = "Ann & Bo's day";
const TOKEN = "em".repeat(16);

afterEach(async () => {
  vi.restoreAllMocks();
  await env.DB.prepare("DELETE FROM photos WHERE event_id IN (SELECT id FROM events WHERE share_token = ?)").bind(TOKEN).run();
  await env.DB.prepare("DELETE FROM events WHERE share_token = ?").bind(TOKEN).run();
});

type Mail = { to: string; subject: string; text: string; html: string };

const mockEmail = () => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
const mailAt = (spy: ReturnType<typeof mockEmail>, i = 0) => JSON.parse(String((spy.mock.calls[i]![1] as RequestInit).body)) as Mail;
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&"));
const buttonLink = (html: string) => /<a href="([^"]+)" style="[^"]*background:#1b1b1b;/.exec(html)?.[1]!.replaceAll("&amp;", "&");
const buttons = (html: string) => html.match(/border-radius:3px;background:#1b1b1b;/g) ?? [];

async function makeEvent(opts: { createdAt?: number; expiresAt?: number; wrapper?: string } = {}) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, wrapper, plan) VALUES ('h@example.com', ?, ?, ?, ?, ?, ?, 'guests_25') RETURNING id",
  )
    .bind(NAME, EVENT_DATE, TOKEN, opts.createdAt ?? RECAP_TIME - 50 * DAY, opts.expiresAt ?? RECAP_TIME + 30 * DAY, opts.wrapper ?? "plum")
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, starred = false) {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', ?, ?)")
    .bind(id, eventId, RECAP_TIME, starred ? RECAP_TIME : null)
    .run();
  return id;
}

async function subscribe(eventId: number) {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'g@example.com', 'unsubtoken', 0, 0)")
    .bind(eventId)
    .run();
}

function expectOurLayout(mail: Mail, opts: { name: string; main: string; unsubscribe?: boolean }) {
  for (const colour of [COBALT, PLUM]) expect(mail.html).not.toContain(colour);
  expect(mail.html).not.toContain('height="4"');
  expect(mail.html).toContain(CARD_STARTS_WITH_HEADING);
  expect(mail.html).toContain(opts.name);
  expect(buttons(mail.html)).toHaveLength(1);
  expect(buttonLink(mail.html)).toBe(opts.main);
  expect(mail.text).toContain(opts.main);
  expect(hrefs(mail.html).some((h) => h.includes("/unsubscribe/"))).toBe(opts.unsubscribe ?? false);
  expect(mail.html).toContain("font-size:16px");
  expect(mail.html.length).toBeLessThan(100_000);
}

describe("emails in our own look", () => {
  it("sign-in starts with the wordmark, with no line above it, and has a button to the sign-in link", async () => {
    const spy = mockEmail();
    await exports.default.fetch(`${ORIGIN}/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "h@example.com" }),
    });
    const mail = mailAt(spy);
    const link = /https:\/\/\S+/.exec(mail.text)![0];
    expectOurLayout(mail, { name: `>everyone<span style="color:#ffba00;">.</span>camera</span></td>`, main: link });
  });

  it("the invite starts with the event's name, with no line above it in the colour the event was once given", async () => {
    const id = await makeEvent();
    await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, 'h@example.com', ?)")
      .bind(await sha256("tok-em"), Date.now() + 3600_000)
      .run();
    const spy = mockEmail();
    await exports.default.fetch(`${ORIGIN}/host/events/${id}/invites`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: "session=tok-em" },
      body: new URLSearchParams({ email: "guest@example.com" }),
      redirect: "manual",
    });
    const mail = mailAt(spy);
    const link = /http:\/\/localhost:8787\/\S+/.exec(mail.text)![0];
    expectOurLayout(mail, { name: ">Ann &#38; Bo&#39;s day</td>", main: link });
    await env.DB.prepare("DELETE FROM invites").run();
  });

  it("the expiry warning links to the host page and offers the zip", async () => {
    const now = Date.now();
    const id = await makeEvent({ createdAt: now - 61 * DAY, expiresAt: now + 29 * DAY });
    const spy = mockEmail();
    await runExpiry(env, now);
    const mail = mailAt(spy);
    expectOurLayout(mail, { name: ">Ann &#38; Bo&#39;s day</td>", main: `http://localhost:8787/host/events/${id}` });
    expect(hrefs(mail.html).some((h) => h.endsWith(".zip"))).toBe(true);
  });

  it("the digest shows up to four thumbnails and an unsubscribe link", async () => {
    const id = await makeEvent({ wrapper: "cobalt" });
    for (let i = 0; i < 6; i++) await addPhoto(id);
    await subscribe(id);
    const spy = mockEmail();
    await runDigests(env, RECAP_TIME + 22 * 60 * 60 * 1000);
    const mail = mailAt(spy);
    expectOurLayout(mail, { name: ">Ann &#38; Bo&#39;s day</td>", main: `http://localhost:8787/e/${TOKEN}`, unsubscribe: true });
    expect(mail.html.match(/<img /g)).toHaveLength(4);
    expect(mail.text).toContain("/unsubscribe/unsubtoken");
    await env.DB.prepare("DELETE FROM digest_subscribers").run();
  });

  it("the recap keeps the unsubscribe link", async () => {
    const id = await makeEvent();
    await addPhoto(id, true);
    await subscribe(id);
    const spy = mockEmail();
    await runRecaps(env, RECAP_TIME);
    expectOurLayout(mailAt(spy), { name: ">Ann &#38; Bo&#39;s day</td>", main: `http://localhost:8787/e/${TOKEN}`, unsubscribe: true });
    await env.DB.prepare("DELETE FROM digest_subscribers").run();
  });

  it("the morning-after summary links to the host's event page", async () => {
    const id = await makeEvent({ createdAt: MORNING_AFTER - 30 * DAY, expiresAt: MORNING_AFTER + 30 * DAY });
    await addPhoto(id);
    const spy = mockEmail();
    await runHostSummaries(env, MORNING_AFTER);
    expectOurLayout(mailAt(spy), { name: ">Ann &#38; Bo&#39;s day</td>", main: `http://localhost:8787/host/events/${id}` });
  });
});

async function sha256(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
