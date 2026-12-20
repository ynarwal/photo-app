import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PACK, PAID_TIERS } from "../src/features/plans/tiers";

const ORIGIN = "https://example.com";
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_pack";

async function signIn(email: string) {
  const token = `tok-packs-${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

function packWebhook(email: unknown, sessionId = "cs_pack", type = "checkout.session.completed", paymentStatus = "paid") {
  return JSON.stringify({ type, data: { object: { id: sessionId, amount_total: 17900, payment_status: paymentStatus, metadata: { kind: "pack", host_email: email } } } });
}

async function sendWebhook(body: string, secret = "whsec_test_stub") {
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": signature }, body })).status;
}

async function pageText(path: string, cookie: string) {
  return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
}

async function creditsOf(email: string) {
  return (await env.DB.prepare("SELECT stripe_session_id, number, plan, event_id, used_at FROM pack_credits WHERE buyer_email = ? ORDER BY id").bind(email).all()).results;
}

afterEach(() => vi.restoreAllMocks());

describe("buying a pack of events", () => {
  it("costs less than buying the events one at a time", () => {
    const single = PAID_TIERS.find((tier) => tier.plan === PACK.tier.plan)!;
    expect(PACK.savedCents).toBe(PACK.events * single.cents - PACK.cents);
    expect(PACK.savedCents).toBeGreaterThan(0);
  });

  it("shows what is in the pack and what it saves", async () => {
    const page = await pageText("/host/packs", await signIn("pack-page@example.com"));
    expect(page).toMatch(/5 events for \$\s*179/);
    expect(page).toContain("room for 250 guests");
    expect(page).toContain("$45.95");
    expect(page).toContain("pack-page@example.com");
    expect(page).not.toContain('id="pack-left"');
  });

  it("sends the host to Stripe Checkout for the pack's price, tied to their email", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ url: CHECKOUT_URL }));
    const res = await exports.default.fetch(`${ORIGIN}/host/packs`, { method: "POST", redirect: "manual", headers: { cookie: await signIn("pack-buy@example.com") } });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(CHECKOUT_URL);
    const sent = new URLSearchParams(String(spy.mock.calls[0]![1]!.body));
    expect(sent.get("mode")).toBe("payment");
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("17900");
    expect(sent.get("customer_email")).toBe("pack-buy@example.com");
    expect(sent.get("metadata[kind]")).toBe("pack");
    expect(sent.get("managed_payments[enabled]")).toBe("false");
    expect(sent.get("metadata[host_email]")).toBe("pack-buy@example.com");
    expect(sent.get("success_url")).toBe(`${ORIGIN}/host/packs?bought={CHECKOUT_SESSION_ID}`);
    expect(await creditsOf("pack-buy@example.com")).toEqual([]);
  });

  it("tells the host when Stripe can't open the payment page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    const res = await exports.default.fetch(`${ORIGIN}/host/packs`, { method: "POST", headers: { cookie: await signIn("pack-down@example.com") } });
    expect(res.status).toBe(502);
  });

  it("brings a signed-out visitor back to the page after they sign in", async () => {
    const login = await (await exports.default.fetch(`${ORIGIN}/login?next=${encodeURIComponent("/host/packs")}`)).text();
    expect(login).toContain('name="next" value="/host/packs"');
    expect(login).toContain("Sign in to see your event packs.");
  });
});

describe("the webhook for a pack", () => {
  it("adds five credits once, however often Stripe sends it", async () => {
    const email = "pack-paid@example.com";
    const host = await signIn(email);
    expect(await pageText("/host/packs?bought=cs_paid", host)).toContain('id="pack-confirming"');
    expect(await sendWebhook(packWebhook(email, "cs_paid"))).toBe(204);
    expect(await sendWebhook(packWebhook(email, "cs_paid"))).toBe(204);
    expect(await creditsOf(email)).toEqual([1, 2, 3, 4, 5].map((number) => ({ stripe_session_id: "cs_paid", number, plan: "guests_250", event_id: null, used_at: null })));
    const page = await pageText("/host/packs?bought=cs_paid", host);
    expect(page).toContain('id="pack-done"');
    expect(page).toContain("<b>5</b> of 5 prepaid events left");
    expect(await pageText("/host", host)).toContain("5 prepaid events left");
  });

  it("adds a second pack on top of the first", async () => {
    const email = "pack-two@example.com";
    await sendWebhook(packWebhook(email, "cs_two_a"));
    await sendWebhook(packWebhook(email, "cs_two_b"));
    expect(await creditsOf(email)).toHaveLength(10);
  });

  it("waits for a delayed payment to clear", async () => {
    const email = "pack-delayed@example.com";
    await sendWebhook(packWebhook(email, "cs_delayed_pack", "checkout.session.completed", "unpaid"));
    expect(await creditsOf(email)).toEqual([]);
    await sendWebhook(packWebhook(email, "cs_delayed_pack", "checkout.session.async_payment_succeeded"));
    expect(await creditsOf(email)).toHaveLength(5);
  });

  it("adds nothing without Stripe's signature or a host's email", async () => {
    const email = "pack-forged@example.com";
    expect(await sendWebhook(packWebhook(email, "cs_forged"), "whsec_wrong")).toBe(400);
    expect(await sendWebhook(packWebhook(undefined, "cs_no_email"))).toBe(204);
    expect(await sendWebhook(packWebhook("not an email", "cs_bad_email"))).toBe(204);
    const added = await env.DB.prepare("SELECT COUNT(*) AS n FROM pack_credits WHERE stripe_session_id IN ('cs_forged', 'cs_no_email', 'cs_bad_email')").first();
    expect(added).toEqual({ n: 0 });
  });

  it("says nothing about prepaid events to a host who has none", async () => {
    expect(await pageText("/host", await signIn("pack-none@example.com"))).not.toMatch(/prepaid events? left/);
  });
});
