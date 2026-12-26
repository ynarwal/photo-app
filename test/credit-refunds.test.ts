import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFullRefund } from "../src/features/plans/stripe";

const ORIGIN = "https://example.com";

async function signIn(email: string) {
  const token = `tok-refunds-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function signature(body: string, secret: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  return `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function sendWebhook(body: string, secret = "whsec_test_stub") {
  const headers = { "stripe-signature": await signature(body, secret) };
  return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers, body })).status;
}

function packWebhook(email: string, sessionId: string, paymentIntent?: string) {
  const session = { id: sessionId, amount_total: 17900, currency: "usd", payment_status: "paid", payment_intent: paymentIntent, metadata: { kind: "pack", host_email: email } };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

function giftWebhook(email: string, sessionId: string, paymentIntent: string) {
  const metadata = { kind: "gift", plan: "guests_500", recipient_email: email, from_name: "Mum" };
  const session = { id: sessionId, amount_total: 2299, currency: "usd", payment_status: "paid", payment_intent: paymentIntent, metadata };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

function refundWebhook(paymentIntent: string, refunded = true) {
  const charge = { id: `ch_${paymentIntent}`, object: "charge", payment_intent: paymentIntent, amount: 17900, amount_refunded: refunded ? 17900 : 5000, refunded };
  return JSON.stringify({ type: "charge.refunded", data: { object: charge } });
}

function mockResend() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "email" }));
}

async function creditsOf(email: string) {
  return (await env.DB.prepare("SELECT stripe_session_id, used_at FROM pack_credits WHERE buyer_email = ? ORDER BY id").bind(email).all()).results;
}

async function pageText(path: string, cookie: string) {
  return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
}

async function createEvent(email: string, cookie: string) {
  await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Gala", date: "2099-08-01" }) });
  return (await env.DB.prepare("SELECT id FROM events WHERE host_email = ? ORDER BY id DESC").bind(email).first<{ id: number }>())!.id;
}

afterEach(() => vi.restoreAllMocks());

describe("reading a refund webhook", () => {
  it("reads a full refund as the payment it gave back", () => {
    expect(parseFullRefund(refundWebhook("pi_full"))).toEqual({ paymentIntent: "pi_full" });
  });

  it("ignores a partial refund and other events", () => {
    expect(parseFullRefund(refundWebhook("pi_part", false))).toBeNull();
    expect(parseFullRefund(packWebhook("a@example.com", "cs_x", "pi_x"))).toBeNull();
    expect(parseFullRefund("not json")).toBeNull();
  });
});

describe("refunding a pack or a gift", () => {
  it("takes away an unused pack's credits, so the host home and upgrade sheet stop offering them", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const email = "refund-pack@example.com";
    const cookie = await signIn(email);
    expect(await sendWebhook(packWebhook(email, "cs_refund_pack", "pi_refund_pack"))).toBe(204);
    const id = await createEvent(email, cookie);
    expect(await pageText("/host", cookie)).toMatch(/5 prepaid events left/);
    expect(await pageText(`/host/events/${id}`, cookie)).toContain("/use-prepaid");

    expect(await sendWebhook(refundWebhook("pi_refund_pack"))).toBe(204);
    expect(await creditsOf(email)).toEqual([]);
    expect(await pageText("/host", cookie)).not.toMatch(/prepaid events? left/);
    expect(await pageText(`/host/events/${id}`, cookie)).not.toContain("/use-prepaid");
  });

  it("takes away an unused gift, so the host home no longer lists it", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockResend();
    const email = "refund-gift@example.com";
    const cookie = await signIn(email);
    expect(await sendWebhook(giftWebhook(email, "cs_refund_gift", "pi_refund_gift"))).toBe(204);
    expect(await pageText("/host", cookie)).toContain("Mum gave you an event");

    expect(await sendWebhook(refundWebhook("pi_refund_gift"))).toBe(204);
    expect(await creditsOf(email)).toEqual([]);
    expect(await pageText("/host", cookie)).not.toContain("gave you an event");
  });

  it("keeps used credits, their upgraded event, and the host's other packs and gifts", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockResend();
    const email = "refund-mixed@example.com";
    const cookie = await signIn(email);
    await sendWebhook(packWebhook(email, "cs_mixed_refunded", "pi_mixed_refunded"));
    await sendWebhook(packWebhook(email, "cs_mixed_kept", "pi_mixed_kept"));
    await sendWebhook(giftWebhook(email, "cs_mixed_gift", "pi_mixed_gift"));
    const id = await createEvent(email, cookie);
    await env.DB.prepare("UPDATE pack_credits SET event_id = ?, used_at = ? WHERE stripe_session_id = 'cs_mixed_refunded' AND number = 1").bind(id, Date.now()).run();
    await env.DB.prepare("UPDATE events SET plan = 'guests_250' WHERE id = ?").bind(id).run();

    expect(await sendWebhook(refundWebhook("pi_mixed_refunded"))).toBe(204);
    const credits = await creditsOf(email);
    expect(credits.filter((credit) => credit.stripe_session_id === "cs_mixed_refunded")).toEqual([{ stripe_session_id: "cs_mixed_refunded", used_at: expect.any(Number) }]);
    expect(credits.filter((credit) => credit.stripe_session_id === "cs_mixed_kept")).toHaveLength(5);
    expect(credits.filter((credit) => credit.stripe_session_id === "cs_mixed_gift")).toHaveLength(1);
    expect(await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first("plan")).toBe("guests_250");
  });

  it("does the same when Stripe sends the refund twice, and a late repeat of the purchase adds nothing back", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const email = "refund-twice@example.com";
    await sendWebhook(packWebhook(email, "cs_refund_twice", "pi_refund_twice"));
    expect(await sendWebhook(refundWebhook("pi_refund_twice"))).toBe(204);
    expect(await sendWebhook(refundWebhook("pi_refund_twice"))).toBe(204);
    expect(await creditsOf(email)).toEqual([]);
    expect(await sendWebhook(packWebhook(email, "cs_refund_twice", "pi_refund_twice"))).toBe(204);
    expect(await creditsOf(email)).toEqual([]);
  });

  it("doesn't send a refunded gift's email when Stripe repeats the purchase", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const email = "refund-unsent@example.com";
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    expect(await sendWebhook(giftWebhook(email, "cs_refund_unsent", "pi_refund_unsent"))).toBe(500);
    expect(await sendWebhook(refundWebhook("pi_refund_unsent"))).toBe(204);
    const sent = mockResend();
    sent.mockClear();
    expect(await sendWebhook(giftWebhook(email, "cs_refund_unsent", "pi_refund_unsent"))).toBe(204);
    expect(sent).not.toHaveBeenCalled();
    expect(await creditsOf(email)).toEqual([]);
  });

  it("leaves the credits alone when the refund isn't signed, or is signed wrongly", async () => {
    const email = "refund-unsigned@example.com";
    await sendWebhook(packWebhook(email, "cs_refund_unsigned", "pi_refund_unsigned"));
    const body = refundWebhook("pi_refund_unsigned");
    expect((await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", body })).status).toBe(400);
    expect(await sendWebhook(body, "whsec_wrong")).toBe(400);
    expect(await creditsOf(email)).toHaveLength(5);
  });

  it("leaves the credits alone after a partial refund", async () => {
    const email = "refund-partial@example.com";
    await sendWebhook(packWebhook(email, "cs_refund_partial", "pi_refund_partial"));
    expect(await sendWebhook(refundWebhook("pi_refund_partial", false))).toBe(204);
    expect(await creditsOf(email)).toHaveLength(5);
  });

  it("asks Stripe which pack an older payment bought, and takes its credits away", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const email = "refund-older@example.com";
    await sendWebhook(packWebhook(email, "cs_refund_older"));
    const stripe = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: [{ id: "cs_refund_older", metadata: { kind: "pack" } }] }));
    expect(await sendWebhook(refundWebhook("pi_refund_older"))).toBe(204);
    expect(String(stripe.mock.calls[0]![0])).toBe("https://api.stripe.com/v1/checkout/sessions?payment_intent=pi_refund_older&limit=1");
    expect(await creditsOf(email)).toEqual([]);
  });

  it("ignores the refund of an event upgrade, and asks Stripe to retry when it can't say what was bought", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const email = "refund-other@example.com";
    await sendWebhook(packWebhook(email, "cs_refund_other"));
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: [{ id: "cs_upgrade", metadata: { event_id: "1", plan: "guests_25" } }] }));
    expect(await sendWebhook(refundWebhook("pi_refund_upgrade"))).toBe(204);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    expect(await sendWebhook(refundWebhook("pi_refund_down"))).toBe(500);
    expect(await creditsOf(email)).toHaveLength(5);
  });
});

it("asks Stripe to send a refund again when Stripe can't be reached to look it up", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const email = "refund-offline@example.com";
  await sendWebhook(packWebhook(email, "cs_refund_offline"));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
  expect(await sendWebhook(refundWebhook("pi_refund_offline"))).toBe(500);
  expect(await creditsOf(email)).toHaveLength(5);
});

it("asks Stripe which gift an older payment bought, and takes its credit away", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const email = "refund-older-gift@example.com";
  mockResend();
  await sendWebhook(giftWebhook(email, "cs_refund_older_gift", "pi_kept_then_lost"));
  await env.DB.prepare("DELETE FROM credit_payments WHERE stripe_session_id = 'cs_refund_older_gift'").run();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: [{ id: "cs_refund_older_gift", metadata: { kind: "gift" } }] }));
  expect(await sendWebhook(refundWebhook("pi_kept_then_lost"))).toBe(204);
  expect(await creditsOf(email)).toEqual([]);
});

it("takes nothing away for another kind of charge event, even one marked refunded", () => {
  const charge = { payment_intent: "pi_1", refunded: true };
  expect(parseFullRefund(JSON.stringify({ type: "charge.updated", data: { object: charge } }))).toBeNull();
  expect(parseFullRefund(JSON.stringify({ type: "charge.refunded", data: { object: charge } }))).toEqual({ paymentIntent: "pi_1" });
});
