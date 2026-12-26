import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const LEGACY_PLANS = ["guests_100", "guests_250"];

async function hash(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = `tok-legacy-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(token), email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function addEvent(email: string, plan = "free") {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Legacy party', '2099-08-01', ?, 0, ?, ?) RETURNING id")
    .bind(email, crypto.randomUUID().replaceAll("-", ""), Date.now() + 30 * 86_400_000, plan)
    .first<{ id: number }>();
  return row!.id;
}

const post = (path: string, cookie: string, form: Record<string, string>) => exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(form) });
const pageText = async (path: string, cookie: string) => (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
const planOf = (id: number) => env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<string>("plan");
const usedCredits = async (email: string) => (await env.DB.prepare("SELECT plan FROM pack_credits WHERE buyer_email = ? AND event_id IS NOT NULL").bind(email).all()).results.map((row) => row.plan);

async function giveCredits(email: string, sessionId: string, plan: string, events = 1) {
  const add = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, ?, ?, ?, ?)");
  await env.DB.batch(Array.from({ length: events }, (_, i) => add.bind(sessionId, i + 1, email, plan, Date.now())));
}

describe("a pack credit for a size no longer sold", () => {
  it.each(LEGACY_PLANS)("moves an event to the biggest size when it was bought as %s", async (plan) => {
    const email = `old-credit-${plan}@example.com`;
    const host = await signIn(email);
    const id = await addEvent(email, "guests_50");
    await giveCredits(email, `cs_old_credit_${plan}`, plan);
    expect(await pageText(`/host/events/${id}`, host)).toContain("You have 1 prepaid event left, for over 50 guests.");
    expect((await post(`/host/events/${id}/use-prepaid`, host, { tier: "guests_500" })).status).toBe(303);
    expect(await planOf(id)).toBe("guests_500");
    expect(await usedCredits(email)).toEqual([plan]);
  });

  it("is counted together with the biggest size's own, and can still be refunded", async () => {
    const email = "old-and-new@example.com";
    await giveCredits(email, "cs_mixed_100", "guests_100", 3);
    await giveCredits(email, "cs_mixed_250", "guests_250", 5);
    await giveCredits(email, "cs_mixed_500", "guests_500", 3);
    const host = await signIn(email);
    expect(await pageText("/host", host)).toContain(">11 prepaid events left, for over 50 guests</a>");
    const packs = await pageText("/host/packs", host);
    expect([...packs.matchAll(/name="pack" value="([^"]*)"/g)].map((match) => match[1]).sort()).toEqual(["cs_mixed_100", "cs_mixed_250", "cs_mixed_500"]);
  });

  it("adds nothing to an event that already has the most room", async () => {
    const email = "old-credit-kept@example.com";
    const host = await signIn(email);
    await giveCredits(email, "cs_kept", "guests_250");
    const id = await addEvent(email, "guests_100");
    const refused = await post(`/host/events/${id}/use-prepaid`, host, { tier: "guests_500" });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe("This event already has room for that many guests.");
    expect(await planOf(id)).toBe("guests_100");
    expect(await usedCredits(email)).toEqual([]);
  });
});

it.each(LEGACY_PLANS)("moves an event to the biggest size with a gift stored as %s", async (plan) => {
  const email = `old-gift-${plan}@example.com`;
  const host = await signIn(email);
  const id = await addEvent(email);
  await giveCredits(email, `cs_old_gift_${plan}`, plan);
  await env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES (?, ?, 'Mum', '', 1)").bind(`cs_old_gift_${plan}`, email).run();
  expect(await pageText("/host", host)).toContain("Mum gave you an event for over 50 guests.");
  expect(await pageText(`/host/events/${id}`, host)).toContain("Use your gifted event for over 50 guests");
  expect((await post(`/host/events/${id}/use-prepaid`, host, { tier: "guests_500" })).status).toBe(303);
  expect(await planOf(id)).toBe("guests_500");
  expect(await usedCredits(email)).toEqual([plan]);
});

it.each(LEGACY_PLANS)("has nothing to upgrade to on an event stored as %s", async (plan) => {
  const email = `old-event-${plan}@example.com`;
  const page = await pageText(`/host/events/${await addEvent(email, plan)}`, await signIn(email));
  expect(page).toContain("Paid · 0 guests");
  expect(page).not.toContain('data-sheet="upgrade-sheet"');
});

it.each(LEGACY_PLANS)("sells %s from no form", async (tier) => {
  const email = `stale-form-${tier}@example.com`;
  const host = await signIn(email);
  const id = await addEvent(email);
  await giveCredits(email, `cs_stale_${tier}`, tier);
  expect((await post(`/host/events/${id}/upgrade`, host, { tier })).status).toBe(400);
  expect((await post("/host/packs", host, { events: "5", tier })).status).toBe(400);
  expect((await post("/gift", host, { tier, email: "friend@example.com", from: "Mum", note: "" })).status).toBe(400);
  expect(await planOf(id)).toBe("free");
});
