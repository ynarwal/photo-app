import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { findHostEvents } from "../src/core/queries";
import { findMemberSites } from "../src/features/host-home/queries";
import { findPackCredits, findUnusedGifts } from "../src/features/plans/queries";
import { findRefundablePacks } from "../src/features/plans/pack-refunds/queries";

const ORIGIN = "https://example.com";
const HOST = "session-queries@example.com";
const HOUR_MS = 60 * 60 * 1000;

async function everythingFor(token: string) {
  const hash = await hashToken(token);
  const [events, credits, gifts, refundable, sites] = await Promise.all([
    findHostEvents(env, hash),
    findPackCredits(env, hash),
    findUnusedGifts(env, hash),
    findRefundablePacks(env, hash, Date.now()),
    findMemberSites(env, hash),
  ]);
  return { events: events.length, credits: credits.sizes.length, gifts: gifts.length, refundable: refundable.length, sites: sites.length };
}

beforeAll(async () => {
  const now = Date.now();
  const addSession = async (token: string, email: string, expiresAt: number) =>
    env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(token), email, expiresAt).run();
  await addSession("live", HOST, now + HOUR_MS);
  await addSession("expired", HOST, now - 1);
  await addSession("someone-else", "other@example.com", now + HOUR_MS);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2099-06-01', ?, ?)").bind(HOST, "7".repeat(32), now),
    env.DB.prepare("INSERT INTO sites (id, name, created_at) VALUES (71, 'Acme', ?)").bind(now),
    env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (71, ?, ?)").bind(HOST, now),
    env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES ('given', ?, 'Bea', '', ?)").bind(HOST, now),
    env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, buyer_email, plan, number, created_at) VALUES ('bought', ?1, 'guests_100', 1, ?2), ('given', ?1, 'guests_100', 1, ?2)").bind(HOST, now),
  ]);
});

describe("queries that look the session up themselves", () => {
  it("find the signed-in host's events, companies and credits", async () => {
    expect(await everythingFor("live")).toEqual({ events: 1, credits: 1, gifts: 1, refundable: 1, sites: 1 });
  });

  it.each(["expired", "someone-else", "unknown"])("find nothing for a session that is %s", async (token) => {
    expect(await everythingFor(token)).toEqual({ events: 0, credits: 0, gifts: 0, refundable: 0, sites: 0 });
  });

  it.each(["/host", "/host/new", "/host/packs"])("send an expired session from %s to sign in", async (path) => {
    const response = await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie: "session=expired" }, redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("/login");
  });

  it("create no event for an expired session", async () => {
    const body = new URLSearchParams({ name: "Sneaky", date: "2099-06-01" });
    const response = await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", headers: { cookie: "session=expired", origin: ORIGIN }, body, redirect: "manual" });
    expect(response.headers.get("location")).toContain("/login");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE name = 'Sneaky'").first("n")).toBe(0);
  });
});
