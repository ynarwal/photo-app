import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refundCheckout } from "../src/features/plans/stripe";

const ORIGIN = "https://example.com";
const REFUNDS_URL = "https://api.stripe.com/v1/refunds";

async function signIn(email: string) {
  const token = `tok-payment-refunds-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function createEvent(email: string) {
  const cookie = await signIn(email);
  await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Refund party", date: "2099-08-01" }) });
  const id = (await env.DB.prepare("SELECT id FROM events WHERE host_email = ? ORDER BY id DESC").bind(email).first<{ id: number }>())!.id;
  return { id, cookie };
}

async function sendWebhook(body: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_test_stub"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": signature }, body })).status;
}

function paid(eventId: number, plan: string, amount: number, name: string, currency = "usd") {
  const session = { id: `cs_${name}`, amount_total: amount, currency, payment_status: "paid", payment_intent: `pi_${name}`, metadata: { event_id: String(eventId), plan } };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

function refunded(name: string, isFull = true) {
  return JSON.stringify({ type: "charge.refunded", data: { object: { id: `ch_${name}`, object: "charge", payment_intent: `pi_${name}`, refunded: isFull } } });
}

type StripeCall = { url: string; method: string; body: Record<string, string> };

function stubStripe(answer: () => Response = () => Response.json({ id: "re_1" })) {
  const calls: StripeCall[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    calls.push({ url: String(input), method: init?.method ?? "GET", body: Object.fromEntries(new URLSearchParams(String(init?.body ?? ""))) });
    return answer();
  });
  return calls;
}

async function planOf(id: number) {
  return (await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<{ plan: string }>())!.plan;
}

async function returnedOf(name: string) {
  return env.DB.prepare("SELECT returned_cents, returned_at IS NOT NULL AS is_returned FROM payment_refunds WHERE stripe_session_id = ?").bind(`cs_${name}`).first();
}

function quiet() {
  return { log: vi.spyOn(console, "log").mockImplementation(() => {}), warn: vi.spyOn(console, "warn").mockImplementation(() => {}), error: vi.spyOn(console, "error").mockImplementation(() => {}) };
}

afterEach(() => vi.restoreAllMocks());

describe("a payment that bought nothing", () => {
  it("refunds a second payment for the tier the event already has, in full and once", async () => {
    const { log } = quiet();
    const stripe = stubStripe();
    const { id } = await createEvent("twice@example.com");
    expect(await sendWebhook(paid(id, "guests_25", 249, "twice_first"))).toBe(204);
    expect(stripe).toEqual([]);

    const second = paid(id, "guests_25", 249, "twice_second");
    expect(await sendWebhook(second)).toBe(204);
    expect(await sendWebhook(second)).toBe(204);

    expect(stripe).toEqual([{ url: REFUNDS_URL, method: "POST", body: { payment_intent: "pi_twice_second", reason: "requested_by_customer", amount: "249" } }]);
    expect(await planOf(id)).toBe("guests_25");
    expect(await returnedOf("twice_second")).toEqual({ returned_cents: 249, is_returned: 1 });
    expect(await returnedOf("twice_first")).toEqual({ returned_cents: null, is_returned: 0 });
    expect(log).toHaveBeenCalledWith(`payment cs_twice_second for event ${id} is owed $2.49 back, and it was refunded`);
  });

  it("refunds a payment for a smaller tier than the event has", async () => {
    quiet();
    const stripe = stubStripe();
    const { id } = await createEvent("smaller@example.com");
    await sendWebhook(paid(id, "guests_50", 749, "smaller_first"));
    expect(await sendWebhook(paid(id, "guests_25", 249, "smaller_second"))).toBe(204);
    expect(stripe.map(({ body }) => body)).toEqual([{ payment_intent: "pi_smaller_second", reason: "requested_by_customer", amount: "249" }]);
    expect(await planOf(id)).toBe("guests_50");
  });

  it("refunds a payment for an event that has been deleted, once", async () => {
    quiet();
    const stripe = stubStripe();
    const body = paid(987_654, "guests_25", 249, "gone");
    expect(await sendWebhook(body)).toBe(204);
    expect(await sendWebhook(body)).toBe(204);
    expect(stripe.map(({ body }) => body)).toEqual([{ payment_intent: "pi_gone", reason: "requested_by_customer", amount: "249" }]);
    expect(await returnedOf("gone")).toEqual({ returned_cents: 249, is_returned: 1 });
  });

  it("asks Stripe to send the webhook again when the refund fails, then refunds once", async () => {
    const { error } = quiet();
    const { id } = await createEvent("refund-fails@example.com");
    stubStripe();
    await sendWebhook(paid(id, "guests_25", 249, "fails_first"));
    const second = paid(id, "guests_25", 249, "fails_second");

    stubStripe(() => Response.json({ error: { type: "api_error" } }, { status: 500 }));
    expect(await sendWebhook(second)).toBe(500);
    expect(await returnedOf("fails_second")).toEqual({ returned_cents: null, is_returned: 0 });
    expect(error).toHaveBeenCalledWith(`payment cs_fails_second for event ${id} is owed $2.49 back, and the refund failed, so Stripe will retry the webhook`);

    const stripe = stubStripe();
    expect(await sendWebhook(second)).toBe(204);
    expect(await sendWebhook(second)).toBe(204);
    expect(stripe).toHaveLength(1);
  });

  it("counts a payment Stripe says is already refunded as refunded", async () => {
    quiet();
    const { id } = await createEvent("already-refunded@example.com");
    stubStripe();
    await sendWebhook(paid(id, "guests_25", 249, "already_first"));
    stubStripe(() => Response.json({ error: { type: "invalid_request_error", code: "charge_already_refunded" } }, { status: 400 }));
    expect(await sendWebhook(paid(id, "guests_25", 249, "already_second"))).toBe(204);
    expect(await returnedOf("already_second")).toEqual({ returned_cents: 249, is_returned: 1 });
  });

  it("leaves the plan alone when Stripe then reports that refund", async () => {
    quiet();
    stubStripe();
    const { id } = await createEvent("own-refund@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "own_first"));
    await sendWebhook(paid(id, "guests_25", 249, "own_second"));
    expect(await sendWebhook(refunded("own_second"))).toBe(204);
    expect(await planOf(id)).toBe("guests_25");
  });
});

describe("an upgrade paid at the full price", () => {
  it("moves the event up and refunds what was paid over the difference", async () => {
    quiet();
    const stripe = stubStripe();
    const { id } = await createEvent("surplus@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "surplus_first"));
    const second = paid(id, "guests_50", 749, "surplus_second");
    expect(await sendWebhook(second)).toBe(204);
    expect(await sendWebhook(second)).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    expect(stripe.map(({ body }) => body)).toEqual([{ payment_intent: "pi_surplus_second", reason: "requested_by_customer", amount: "249" }]);
    expect(await returnedOf("surplus_second")).toEqual({ returned_cents: 249, is_returned: 1 });
  });

  it("refunds nothing when the difference was what the host paid", async () => {
    quiet();
    const stripe = stubStripe();
    const { id } = await createEvent("difference@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "difference_first"));
    expect(await sendWebhook(paid(id, "guests_50", 500, "difference_second"))).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    expect(stripe).toEqual([]);
  });
});

describe("a full refund of an event payment", () => {
  it("moves the event back to free, keeping its expiry date and its photos, and says so on the host page", async () => {
    const { log } = quiet();
    const { id, cookie } = await createEvent("refund-to-free@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "to_free"));
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('refund-kept', ?, 'Ada', 'image/jpeg', 1)").bind(id).run();
    const before = await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first("expires_at");

    expect(await sendWebhook(refunded("to_free"))).toBe(204);

    expect(await planOf(id)).toBe("free");
    expect(await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first("expires_at")).toBe(before);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(id).first("n")).toBe(1);
    expect(log).toHaveBeenCalledWith(`refund of cs_to_free moved event ${id} back from guests_25 to free`);
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();
    expect(page).toContain("Free · 0 of 10 guests");
  });

  it("moves an upgraded event back to the tier it had before", async () => {
    quiet();
    const { id } = await createEvent("refund-to-tier@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "to_tier_first"));
    await sendWebhook(paid(id, "guests_50", 500, "to_tier_second"));
    expect(await sendWebhook(refunded("to_tier_second"))).toBe(204);
    expect(await planOf(id)).toBe("guests_25");
  });

  it("moves the event down once, however often Stripe sends the refund", async () => {
    quiet();
    const { id } = await createEvent("refund-repeat@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "repeat_first"));
    await sendWebhook(refunded("repeat_first"));
    await sendWebhook(paid(id, "guests_25", 249, "repeat_again"));
    expect(await planOf(id)).toBe("guests_25");

    expect(await sendWebhook(refunded("repeat_first"))).toBe(204);
    expect(await planOf(id)).toBe("guests_25");
  });

  it("leaves the plan alone after a partial refund", async () => {
    quiet();
    const { id } = await createEvent("refund-partial@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "partial"));
    expect(await sendWebhook(refunded("partial", false))).toBe(204);
    expect(await planOf(id)).toBe("guests_25");
  });

  it("leaves an event that has since moved up where it is, and logs it for the owner", async () => {
    const { warn } = quiet();
    const { id } = await createEvent("refund-moved-on@example.com");
    await sendWebhook(paid(id, "guests_25", 249, "moved_first"));
    await sendWebhook(paid(id, "guests_50", 500, "moved_second"));
    expect(await sendWebhook(refunded("moved_first"))).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    expect(warn).toHaveBeenCalledWith(`refund of cs_moved_first left event ${id} on guests_50, because it has moved on from the guests_25 this payment bought`);
  });
});

it("closes a new Checkout page about half an hour after it opens", async () => {
  const { id, cookie } = await createEvent("checkout-expires@example.com");
  const stripe = stubStripe(() => Response.json({ id: "cs_test", url: "https://checkout.stripe.com/c/pay/cs_test" }));
  const before = Math.floor(Date.now() / 1000);
  await exports.default.fetch(`${ORIGIN}/host/events/${id}/upgrade`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ tier: "guests_25" }) });
  const expiresAt = Number(stripe[0]!.body.expires_at);
  expect(expiresAt).toBeGreaterThanOrEqual(before + 30 * 60);
  expect(expiresAt).toBeLessThanOrEqual(before + 32 * 60);
});

describe("asking Stripe for a refund", () => {
  it("sends back the whole payment when no amount is given", async () => {
    const stripe = stubStripe();
    expect(await refundCheckout(env, "cs_whole", "pi_whole")).toBe("pi_whole");
    expect(stripe.map(({ body }) => body)).toEqual([{ payment_intent: "pi_whole", reason: "requested_by_customer" }]);
  });

  it("counts a payment already refunded in full as refunded, and any other refusal as not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubStripe(() => Response.json({ error: { type: "invalid_request_error", code: "charge_already_refunded" } }, { status: 400 }));
    expect(await refundCheckout(env, "cs_done", "pi_done")).toBe("pi_done");
    stubStripe(() => Response.json({ error: { type: "invalid_request_error", code: "charge_disputed" } }, { status: 400 }));
    expect(await refundCheckout(env, "cs_disputed", "pi_disputed")).toBeNull();
  });
});
