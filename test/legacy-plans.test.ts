import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

const ORIGIN = "https://example.com";
const REFUNDS_URL = "https://api.stripe.com/v1/refunds";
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

async function sendWebhook(body: string, secret = "whsec_test_stub") {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": signature }, body })).status;
}

function checkout(name: string, amount: number, metadata: Record<string, string>) {
  const session = { id: `cs_${name}`, amount_total: amount, currency: "usd", payment_status: "paid", payment_intent: `pi_${name}`, metadata };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

const eventPaid = (id: number, plan: string, amount: number, name: string) => checkout(name, amount, { event_id: String(id), plan });

function stubOutside() {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "sent" }));
  const refunds = () => fetched.mock.calls.filter(([url]) => String(url) === REFUNDS_URL).map(([, init]) => Object.fromEntries(new URLSearchParams(String(init?.body))));
  return { warn, refunds };
}

const post = (path: string, cookie: string, form: Record<string, string>) => exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(form) });
const pageText = async (path: string, cookie: string) => (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
const planOf = (id: number) => env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<string>("plan");
const usedCredits = async (email: string) => (await env.DB.prepare("SELECT plan FROM pack_credits WHERE buyer_email = ? AND event_id IS NOT NULL").bind(email).all()).results.map((row) => row.plan);

async function giveCredits(email: string, sessionId: string, plan: string, events = 1) {
  const add = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, ?, ?, ?, ?)");
  await env.DB.batch(Array.from({ length: events }, (_, i) => add.bind(sessionId, i + 1, email, plan, Date.now())));
}

afterEach(() => vi.restoreAllMocks());

describe("a payment for a size no longer sold, from a Checkout page opened before it went", () => {
  it.each([
    ["free", "guests_100", 1749],
    ["guests_25", "guests_100", 1500],
    ["free", "guests_250", 4499],
    ["guests_50", "guests_250", 3750],
  ])("moves an event from %s to %s with nothing owed back", async (from, plan, amount) => {
    const { warn, refunds } = stubOutside();
    const email = `in-flight-${from}-${plan}@example.com`;
    const id = await addEvent(email, from);
    const body = eventPaid(id, plan, amount, `inflight_${from}_${plan}`);

    expect(await sendWebhook(body, "whsec_wrong")).toBe(400);
    expect(await planOf(id)).toBe(from);
    expect(await sendWebhook(body)).toBe(204);
    expect(await sendWebhook(body)).toBe(204);

    expect(await planOf(id)).toBe(plan);
    expect(refunds()).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    const page = await pageText(`/host/events/${id}?checkout=done&tier=${plan}`, await signIn(email));
    expect(page).toContain("now has room for over 50 guests.");
    expect(page).not.toContain('data-sheet="upgrade-sheet"');
  });

  it("keeps the old price of the biggest size without sending any of it back, however often Stripe says so", async () => {
    const { warn, refunds } = stubOutside();
    const id = await addEvent("in-flight-big@example.com");
    const body = eventPaid(id, "guests_500", 6999, "inflight_big");
    expect(await sendWebhook(body)).toBe(204);
    expect(await sendWebhook(body)).toBe(204);
    expect(await planOf(id)).toBe("guests_500");
    expect(refunds()).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(LEGACY_PLANS)("sends all of it back when the event was on %s, which already has the most room", async (plan) => {
    const { refunds } = stubOutside();
    const id = await addEvent(`in-flight-up-${plan}@example.com`, plan);
    expect(await sendWebhook(eventPaid(id, "guests_500", 5250, `inflight_up_${plan}`))).toBe(204);
    expect(await planOf(id)).toBe(plan);
    expect(refunds()).toEqual([{ payment_intent: `pi_inflight_up_${plan}`, reason: "requested_by_customer", amount: "5250" }]);
  });

  it("adds a gift's event at the price it had, and using it gives the biggest size", async () => {
    const { warn } = stubOutside();
    const email = "in-flight-gift@example.com";
    expect(await sendWebhook(checkout("inflight_gift", 1749, { kind: "gift", plan: "guests_100", recipient_email: email, from_name: "Mum" }))).toBe(204);
    expect(warn).not.toHaveBeenCalled();

    const host = await signIn(email);
    expect(await pageText("/host", host)).toContain("Mum gave you an event for over 50 guests.");
    const id = await addEvent(email);
    expect((await post(`/host/events/${id}/use-prepaid`, host, { tier: "guests_500" })).status).toBe(303);
    expect(await planOf(id)).toBe("guests_500");
    expect(await usedCredits(email)).toEqual(["guests_100"]);
  });
});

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

it.each(LEGACY_PLANS)("sells %s from no form, even one opened before it went", async (tier) => {
  const { warn } = stubOutside();
  const email = `stale-form-${tier}@example.com`;
  const host = await signIn(email);
  const id = await addEvent(email);
  await giveCredits(email, `cs_stale_${tier}`, tier);
  expect((await post(`/host/events/${id}/upgrade`, host, { tier })).status).toBe(400);
  expect((await post("/host/packs", host, { events: "5", tier })).status).toBe(400);
  expect((await post("/gift", host, { tier, email: "friend@example.com", from: "Mum", note: "" })).status).toBe(400);
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
  expect(await planOf(id)).toBe("free");
});

describe("photos held past the old limit of a size no longer sold", () => {
  async function addHeldPhoto(eventId: number) {
    const id = crypto.randomUUID();
    const guestId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ?1, 'g' || value, value FROM json_each(?2)").bind(eventId, JSON.stringify(Array.from({ length: 120 }, (_, i) => i))),
      env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, 1000)").bind(eventId, guestId),
      env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, held) VALUES (?, ?, 'Late', 'image/jpeg', 0, ?, 1)").bind(id, eventId, guestId),
    ]);
    return id;
  }
  const isHeld = (id: string) => env.DB.prepare("SELECT held FROM photos WHERE id = ?").bind(id).first<number>("held");

  it("come out with the nightly jobs, and other plans keep theirs", async () => {
    stubOutside();
    const [old100, old250, small] = await Promise.all(["guests_100", "guests_250", "guests_50"].map(async (plan) => addHeldPhoto(await addEvent(`held-${plan}@example.com`, plan))));
    await worker.scheduled({ cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController, env);
    expect([await isHeld(old100!), await isHeld(old250!), await isHeld(small!)]).toEqual([0, 0, 1]);
  });
});
