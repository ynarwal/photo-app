import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "../src/core/host-session";
import { ADDRESS_EMAILS_PER_DAY, HOST_EMAILS_PER_HOUR, LINK_REQUESTS_PER_HOUR } from "../src/features/invites/queries";

const ORIGIN = "https://example.com";
const HOST = "limits-host@example.com";
const COOKIE = "session=limits-session";
const HOUR_MS = 3600_000;

type Plan = "before_pricing" | "free" | "guests_25";

async function makeEvent(plan: Plan): Promise<{ id: number; token: string }> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, invite_only, plan) VALUES (?, 'Limited party', '2026-06-01', ?, ?, 1, ?) RETURNING id")
    .bind(HOST, token, Date.now(), plan)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

function invite(eventId: number, email: string) {
  return env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)").bind(eventId, email, crypto.randomUUID().replaceAll("-", ""), Date.now());
}

function sentEarlier(column: "sender" | "email" | "ip", value: string, count: number, ago = 60_000) {
  return env.DB.batch(Array.from({ length: count }, () => env.DB.prepare(`INSERT INTO invite_sends (${column}, sent_at) VALUES (?, ?)`).bind(value, Date.now() - ago)));
}

const hostPost = (path: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie: COOKIE }, body: new URLSearchParams(fields), redirect: "manual" });

const askForLink = (token: string, email: string, ip: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/invite-link`, { method: "POST", headers: { "cf-connecting-ip": ip }, body: new URLSearchParams({ email }), redirect: "manual" });

const invitesOf = (eventId: number) => env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE event_id = ?").bind(eventId).first("n");

function mailSpy() {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
}

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM invite_sends"),
    env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("limits-session"), HOST, Date.now() + HOUR_MS),
  ]);
});
afterEach(() => vi.restoreAllMocks());

describe("how many guests a host can invite", () => {
  it("stops at the plan's guest limit, and says so without emailing", async () => {
    const { id } = await makeEvent("guests_25");
    await env.DB.batch(Array.from({ length: 25 }, (_, i) => invite(id, `guest-${i}@example.com`)));
    const spy = mailSpy();
    const full = await hostPost(`/host/events/${id}/invites`, { email: "one-more@example.com" });
    expect(full.status).toBe(409);
    expect(await full.text()).toBe("This event can have 25 invited guests. Remove one to invite someone else.");
    expect(spy).not.toHaveBeenCalled();
    expect(await invitesOf(id)).toBe(25);
    expect((await hostPost(`/host/events/${id}/invites/remove`, { email: "guest-0@example.com" })).status).toBe(303);
    expect((await hostPost(`/host/events/${id}/invites`, { email: "one-more@example.com" })).status).toBe(303);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("stops an event from before pricing at 500", async () => {
    const { id } = await makeEvent("before_pricing");
    for (let from = 0; from < 500; from += 50) await env.DB.batch(Array.from({ length: 50 }, (_, i) => invite(id, `guest-${from + i}@example.com`)));
    mailSpy();
    expect((await hostPost(`/host/events/${id}/invites`, { email: "one-more@example.com" })).status).toBe(409);
    expect(await invitesOf(id)).toBe(500);
  });
});

describe("how many invitation emails a host can send", () => {
  it("adds the guest but sends nothing once the host has sent too many this hour", async () => {
    const { id } = await makeEvent("guests_25");
    await sentEarlier("sender", HOST, HOST_EMAILS_PER_HOUR);
    const spy = mailSpy();
    const refused = await hostPost(`/host/events/${id}/invites`, { email: "late@example.com" });
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe("late@example.com is on the guest list, but too many invitations have gone out for now. In an hour, reload the page and press Resend beside their address.");
    expect(spy).not.toHaveBeenCalled();
    expect(await invitesOf(id)).toBe(1);
  });

  it("counts only the last hour, and clears rows older than a day", async () => {
    const { id } = await makeEvent("guests_25");
    await sentEarlier("sender", HOST, HOST_EMAILS_PER_HOUR, HOUR_MS + 60_000);
    await sentEarlier("sender", HOST, 1, 25 * HOUR_MS);
    const spy = mailSpy();
    expect((await hostPost(`/host/events/${id}/invites`, { email: "next-hour@example.com" })).status).toBe(303);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM invite_sends").first("n")).toBe(HOST_EMAILS_PER_HOUR + 1);
  });

  it("stops Resend once an address has had its emails for the day, from any host", async () => {
    const { id } = await makeEvent("guests_25");
    await invite(id, "flooded@example.com").run();
    await sentEarlier("email", "flooded@example.com", ADDRESS_EMAILS_PER_DAY, 23 * HOUR_MS);
    const spy = mailSpy();
    expect((await hostPost(`/host/events/${id}/invites/resend`, { email: "flooded@example.com" })).status).toBe(429);
    expect(spy).not.toHaveBeenCalled();
  });

  it("refuses Resend on a free event", async () => {
    const { id } = await makeEvent("free");
    await invite(id, "free-guest@example.com").run();
    const spy = mailSpy();
    expect((await hostPost(`/host/events/${id}/invites/resend`, { email: "free-guest@example.com" })).status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("how often a guest can ask for their link again", () => {
  it("answers the same but sends nothing once the address has had its emails for the day", async () => {
    const { id, token } = await makeEvent("guests_25");
    await invite(id, "asked@example.com").run();
    await sentEarlier("email", "asked@example.com", ADDRESS_EMAILS_PER_DAY - 1);
    const spy = mailSpy();
    const last = await askForLink(token, "asked@example.com", "10.9.0.1");
    const over = await askForLink(token, "asked@example.com", "10.9.0.2");
    const uninvited = await askForLink(token, "nobody@example.com", "10.9.0.3");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(over.status).toBe(200);
    const answer = await uninvited.text();
    expect(await last.text()).toBe(answer);
    expect(await over.text()).toBe(answer);
  });

  it("refuses an address that asks too often, whoever it asks for", async () => {
    const { id, token } = await makeEvent("guests_25");
    await invite(id, "in@example.com").run();
    await sentEarlier("ip", "10.9.1.1", LINK_REQUESTS_PER_HOUR);
    const spy = mailSpy();
    const invited = await askForLink(token, "in@example.com", "10.9.1.1");
    const uninvited = await askForLink(token, "out@example.com", "10.9.1.1");
    expect(invited.status).toBe(429);
    expect(uninvited.status).toBe(429);
    expect(await invited.text()).toBe(await uninvited.text());
    expect(spy).not.toHaveBeenCalled();
    expect((await askForLink(token, "in@example.com", "10.9.1.2")).status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("counts every request, invited or not", async () => {
    const { token } = await makeEvent("guests_25");
    mailSpy();
    for (let i = 0; i < LINK_REQUESTS_PER_HOUR; i++) expect((await askForLink(token, `guess-${i}@example.com`, "10.9.2.1")).status).toBe(200);
    expect((await askForLink(token, "guess-again@example.com", "10.9.2.1")).status).toBe(429);
  });
});
