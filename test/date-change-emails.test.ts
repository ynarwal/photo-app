import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runHostSummaries, runRecaps } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const HOST = "date-change@example.com";
const GUEST = "date-change-guest@example.com";

const dateIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY;

type Mail = { to: string };
let mails: Mail[];
beforeEach(() => {
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    mails.push(JSON.parse(String(init!.body)) as Mail);
    return new Response("{}");
  });
});
afterEach(() => vi.restoreAllMocks());
const sentTo = (email: string) => mails.filter((mail) => mail.to === email).length;

async function eventWithEmailsSent(date: string): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', ?, ?, ?, ?, 'guests_50') RETURNING id",
  )
    .bind(HOST, date, crypto.randomUUID(), daysAfter(date, -1), daysAfter(date, 300))
    .first<{ id: number }>();
  const id = row!.id;
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved, starred_at) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', ?, 1, ?)")
    .bind(crypto.randomUUID(), id, Date.now(), Date.now())
    .run();
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)").bind(id, GUEST, crypto.randomUUID()).run();
  await sendEmailsAfter(date);
  expect([sentTo(HOST), sentTo(GUEST)]).toEqual([1, 1]);
  return id;
}

async function sendEmailsAfter(date: string): Promise<void> {
  await runHostSummaries(env, daysAfter(date, 1.6));
  await runRecaps(env, daysAfter(date, 30));
}

async function saveDetails(id: number, name: string, date: string): Promise<void> {
  const session = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + DAY).run();
  const body = new URLSearchParams({ name, date });
  const response = await exports.default.fetch(`${ORIGIN}/host/events/${id}/details`, { method: "POST", body, headers: { cookie: `session=${session}` }, redirect: "manual" });
  expect(response.status).toBe(303);
}

describe("the emails sent after an event, when the host changes its details", () => {
  it("go out again after a new date that is still to come", async () => {
    const id = await eventWithEmailsSent(dateIn(-3));
    const realDate = dateIn(28);
    await saveDetails(id, "Party", realDate);
    await sendEmailsAfter(realDate);
    expect([sentTo(HOST), sentTo(GUEST)]).toEqual([2, 2]);
  });

  it.each([
    { change: "only the name changes", name: "Our party", date: dateIn(-3) },
    { change: "the new date has passed too", name: "Party", date: dateIn(-2) },
  ])("don't go out twice when $change", async ({ name, date }) => {
    const id = await eventWithEmailsSent(dateIn(-3));
    await saveDetails(id, name, date);
    await sendEmailsAfter(date);
    expect([sentTo(HOST), sentTo(GUEST)]).toEqual([1, 1]);
  });
});
