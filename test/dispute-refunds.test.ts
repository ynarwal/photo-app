import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFullRefund } from "../src/features/plans/stripe";

const ORIGIN = "https://example.com";

async function signIn(email: string) {
  const token = `tok-disputes-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function createEvent(email: string) {
  const cookie = await signIn(email);
  await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Dispute party", date: "2099-08-01" }) });
  return (await env.DB.prepare("SELECT id FROM events WHERE host_email = ? ORDER BY id DESC").bind(email).first<{ id: number }>())!.id;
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

function checkout(name: string, amount: number, metadata: Record<string, string>) {
  const session = { id: `cs_${name}`, amount_total: amount, currency: "usd", payment_status: "paid", payment_intent: `pi_${name}`, metadata };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

function eventPaid(eventId: number, plan: string, amount: number, name: string) {
  return checkout(name, amount, { event_id: String(eventId), plan });
}

function packPaid(email: string, name: string) {
  return checkout(name, 17900, { kind: "pack", host_email: email });
}

function giftPaid(email: string, name: string) {
  return checkout(name, 1749, { kind: "gift", plan: "guests_100", recipient_email: email, from_name: "Mum" });
}

function dispute(name: string, status: string, type = "charge.dispute.closed") {
  const object = { id: `du_${name}`, object: "dispute", charge: `ch_${name}`, payment_intent: `pi_${name}`, amount: 249, status };
  return JSON.stringify({ type, data: { object } });
}

function refunded(name: string) {
  return JSON.stringify({ type: "charge.refunded", data: { object: { id: `ch_${name}`, object: "charge", payment_intent: `pi_${name}`, refunded: true } } });
}

async function planOf(id: number) {
  return (await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<{ plan: string }>())!.plan;
}

async function refundRowOf(name: string) {
  return env.DB.prepare("SELECT refunded_at IS NOT NULL AS is_refunded FROM payment_refunds WHERE stripe_session_id = ?").bind(`cs_${name}`).first();
}

async function creditsOf(email: string) {
  return (await env.DB.prepare("SELECT stripe_session_id, used_at FROM pack_credits WHERE buyer_email = ? ORDER BY id").bind(email).all()).results;
}

function quiet() {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "email" }));
}

afterEach(() => vi.restoreAllMocks());

describe("reading a dispute webhook", () => {
  it("reads a lost dispute as the payment taken back", () => {
    expect(parseFullRefund(dispute("lost", "lost"))).toEqual({ paymentIntent: "pi_lost" });
  });

  it("ignores a dispute that is opened, still open, or won", () => {
    expect(parseFullRefund(dispute("opened", "needs_response", "charge.dispute.created"))).toBeNull();
    expect(parseFullRefund(dispute("opened_lost", "lost", "charge.dispute.created"))).toBeNull();
    expect(parseFullRefund(dispute("won", "won"))).toBeNull();
    expect(parseFullRefund(dispute("review", "under_review"))).toBeNull();
  });
});

describe("a dispute the host wins with their bank", () => {
  it("moves an event back the way a full refund does", async () => {
    quiet();
    const refundedId = await createEvent("dispute-refund-twin@example.com");
    const disputedId = await createEvent("dispute-event@example.com");
    for (const [id, prefix] of [[refundedId, "twin"], [disputedId, "disputed"]] as const) {
      await sendWebhook(eventPaid(id, "guests_25", 249, `${prefix}_first`));
      await sendWebhook(eventPaid(id, "guests_50", 500, `${prefix}_second`));
    }

    expect(await sendWebhook(refunded("twin_second"))).toBe(204);
    expect(await sendWebhook(dispute("disputed_second", "lost"))).toBe(204);

    expect(await planOf(refundedId)).toBe("guests_25");
    expect(await planOf(disputedId)).toBe("guests_25");
    expect(await refundRowOf("disputed_second")).toEqual(await refundRowOf("twin_second"));
    expect(await refundRowOf("disputed_second")).toEqual({ is_refunded: 1 });
  });

  it("takes away a pack's unused credits and keeps a used one", async () => {
    quiet();
    const email = "dispute-pack@example.com";
    const id = await createEvent(email);
    await sendWebhook(packPaid(email, "dispute_pack"));
    await env.DB.prepare("UPDATE pack_credits SET event_id = ?, used_at = ? WHERE stripe_session_id = 'cs_dispute_pack' AND number = 1").bind(id, Date.now()).run();

    expect(await sendWebhook(dispute("dispute_pack", "lost"))).toBe(204);

    expect(await creditsOf(email)).toEqual([{ stripe_session_id: "cs_dispute_pack", used_at: expect.any(Number) }]);
  });

  it("takes away an unused gift", async () => {
    quiet();
    const email = "dispute-gift@example.com";
    await sendWebhook(giftPaid(email, "dispute_gift"));
    expect(await creditsOf(email)).toHaveLength(1);

    expect(await sendWebhook(dispute("dispute_gift", "lost"))).toBe(204);

    expect(await creditsOf(email)).toEqual([]);
  });
});

describe("a dispute that changes nothing", () => {
  it("leaves the event, pack and gift as they were when the dispute is opened or won", async () => {
    quiet();
    const email = "dispute-won@example.com";
    const id = await createEvent(email);
    await sendWebhook(eventPaid(id, "guests_25", 249, "won_event"));
    await sendWebhook(packPaid(email, "won_pack"));
    await sendWebhook(giftPaid(email, "won_gift"));

    for (const name of ["won_event", "won_pack", "won_gift"]) {
      expect(await sendWebhook(dispute(name, "needs_response", "charge.dispute.created"))).toBe(204);
      expect(await sendWebhook(dispute(name, "won"))).toBe(204);
    }

    expect(await planOf(id)).toBe("guests_25");
    expect(await refundRowOf("won_event")).toEqual({ is_refunded: 0 });
    expect(await creditsOf(email)).toHaveLength(6);
  });

  it("ignores a lost dispute that isn't signed, or is signed wrongly", async () => {
    quiet();
    const email = "dispute-unsigned@example.com";
    const id = await createEvent(email);
    await sendWebhook(eventPaid(id, "guests_25", 249, "unsigned_event"));
    await sendWebhook(packPaid(email, "unsigned_pack"));

    for (const name of ["unsigned_event", "unsigned_pack"]) {
      const body = dispute(name, "lost");
      expect((await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", body })).status).toBe(400);
      expect(await sendWebhook(body, "whsec_wrong")).toBe(400);
    }

    expect(await planOf(id)).toBe("guests_25");
    expect(await creditsOf(email)).toHaveLength(5);
  });
});
