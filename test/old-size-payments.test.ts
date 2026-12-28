import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const OLD_SIZES = [
  { plan: "guests_100", usd: 1749 },
  { plan: "guests_250", usd: 4499 },
];

function checkout(sessionId: string, amount: number, metadata: Record<string, string>) {
  const session = { id: sessionId, amount_total: amount, currency: "usd", payment_status: "paid", payment_intent: `pi_${sessionId}`, metadata };
  return { type: "checkout.session.async_payment_succeeded", data: { object: session } };
}

async function send(event: object) {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_test_stub"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return (await exports.default.fetch("https://example.com/stripe/webhook", { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body })).status;
}

async function addEvent(plan: string) {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('old@example.com', 'Party', '2099-08-01', ?, 0, 0, ?) RETURNING id")
    .bind(crypto.randomUUID().replaceAll("-", ""), plan)
    .first<{ id: number }>();
  return row!.id;
}

const eventRow = (id: number) => env.DB.prepare("SELECT plan, expires_at FROM events WHERE id = ?").bind(id).first<{ plan: string; expires_at: number }>();
const creditsOf = async (sessionId: string) =>
  (await env.DB.prepare("SELECT buyer_email, plan, COUNT(*) AS events FROM pack_credits WHERE stripe_session_id = ? GROUP BY buyer_email, plan").bind(sessionId).all()).results;

function mockFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "ok" }));
}

const resendCalls = (spy: ReturnType<typeof mockFetch>) => spy.mock.calls.filter(([input]) => String(input).includes("api.resend.com"));
const refundCalls = (spy: ReturnType<typeof mockFetch>) => spy.mock.calls.filter(([input]) => String(input).includes("/v1/refunds"));

afterEach(() => vi.restoreAllMocks());

describe("a payment at an old size that Stripe confirms after the price change", () => {
  it.each(OLD_SIZES)("moves the event to the over 50 guests size when it named $plan", async ({ plan, usd }) => {
    const spy = mockFetch();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const old = await addEvent("free");
    const current = await addEvent("free");
    expect(await send(checkout(`cs_old_event_${plan}`, usd, { event_id: String(old), plan }))).toBe(204);
    expect(await send(checkout(`cs_new_event_${plan}`, 2299, { event_id: String(current), plan: "guests_500" }))).toBe(204);
    const upgraded = await eventRow(old);
    expect(upgraded?.plan).toBe("guests_500");
    expect(upgraded?.expires_at).toBe((await eventRow(current))?.expires_at);
    expect(upgraded?.expires_at).toBeGreaterThan(0);
    expect(refundCalls(spy)).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("still refunds a payment at an old size for an event that already has the most room", async () => {
    const spy = mockFetch();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = await addEvent("guests_100");
    expect(await send(checkout("cs_old_kept", 2750, { event_id: String(id), plan: "guests_250" }))).toBe(204);
    expect((await eventRow(id))?.plan).toBe("guests_100");
    expect(refundCalls(spy)).toHaveLength(1);
  });

  it.each(OLD_SIZES)("gives a gift's person one over 50 guests event, and emails them, when it named $plan", async ({ plan, usd }) => {
    const spy = mockFetch();
    const email = `gift-${plan}@example.com`;
    const metadata = { kind: "gift", plan, recipient_email: email, from_name: "Mum", note: "" };
    expect(await send(checkout(`cs_old_gift_${plan}`, usd, metadata))).toBe(204);
    expect(await creditsOf(`cs_old_gift_${plan}`)).toEqual([{ buyer_email: email, plan: "guests_500", events: 1 }]);
    const emails = resendCalls(spy);
    expect(emails).toHaveLength(1);
    expect(String(emails[0]![1]!.body)).toContain("over 50 guests");
  });

  it.each([
    { plan: "guests_100", events: "3", usd: 3 * 1574 },
    { plan: "guests_100", events: "5", usd: 5 * 1399 },
    { plan: "guests_250", events: "10", usd: 10 * 3374 },
    { plan: "guests_250", events: "20", usd: 20 * 3149 },
  ])("gives a pack of $events at $plan that many over 50 guests events", async ({ plan, events, usd }) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sessionId = `cs_old_pack_${plan}_${events}`;
    expect(await send(checkout(sessionId, usd, { kind: "sized_pack", host_email: "packs@example.com", events, plan }))).toBe(204);
    expect(await creditsOf(sessionId)).toEqual([{ buyer_email: "packs@example.com", plan: "guests_500", events: Number(events) }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("adds nothing for a pack at an old size paid a cent short", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await send(checkout("cs_old_pack_short", 3 * 1574 - 1, { kind: "sized_pack", host_email: "packs@example.com", events: "3", plan: "guests_100" }))).toBe(204);
    expect(await creditsOf("cs_old_pack_short")).toEqual([]);
  });
});
