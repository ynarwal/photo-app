import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageOfSize } from "./fake-images";
import { PAID_TIERS, PHOTO_LIMITS } from "../src/features/plans/tiers";
import { signedGuestCookie } from "./guest-cookie";
import { TODAY } from "./today";

const ORIGIN = "https://example.com";
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_123";
let count = 0;

async function hash(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = `tok-checkout-${++count}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function createFreeEvent(email: string) {
  const host = await signIn(email);
  const created = await exports.default.fetch(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: host, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Checkout party", date: TODAY }),
  });
  expect(created.status).toBe(303);
  const row = await env.DB.prepare("SELECT id, share_token FROM events WHERE host_email = ?").bind(email).first<{ id: number; share_token: string }>();
  return { id: row!.id, token: row!.share_token, host };
}

// The response is built inside the call, because the Workers runtime won't read a body made for another request.
function stubStripe(status = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "cs_test_123", url: CHECKOUT_URL }, { status }));
}

function upgrade(id: number, cookie: string, tier: string) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/upgrade`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ tier }),
  });
}

async function planOf(id: number) {
  return (await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<{ plan: string }>())!.plan;
}

afterEach(() => vi.restoreAllMocks());

describe("upgrading a free event", () => {
  it("shows a page that says nothing was charged and leads back to the prices when Stripe is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubStripe(500);
    const { id, host } = await createFreeEvent("checkout-way-back@example.com");
    const res = await upgrade(id, host, "guests_25");
    expect(res.status).toBe(502);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const page = await res.text();
    expect(page).toContain("You haven’t been charged.");
    expect(page).toContain(`href="/host/events/${id}/upgrade"`);
  });

  it("names the letters of a plain refusal, so its apostrophes aren't garbled", async () => {
    const { id, host } = await createFreeEvent("checkout-garbled@example.com");
    const res = await upgrade(id, host, "free");
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("shows the host every paid tier with its guest limit and price", async () => {
    const { id, host } = await createFreeEvent("checkout-tiers@example.com");
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(page).toContain('id="upgrade"');
    const tiers = [...page.matchAll(/<span class="title">((?:Up to|Over) \d+) guests<\/span><span class="price">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
    expect(tiers).toEqual([
      ["Up to 25", "$2.49"],
      ["Up to 50", "$7.49"],
      ["Over 50", "$22.99"],
    ]);
  });

  it("opens the tier list when the signed-in host follows the link from the limit emails", async () => {
    const { id, host } = await createFreeEvent("checkout-link@example.com");
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/upgrade`, { headers: { cookie: host } });
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toMatch(/<dialog id="upgrade-sheet"[^>]* data-open-on-load=""/);
    expect(page).toContain('<span class="title">Up to 25 guests</span>');
    const plain = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(plain).not.toContain("data-open-on-load");
  });

  it("sends a signed-out visitor to sign in and back, without revealing the event", async () => {
    const { id } = await createFreeEvent("checkout-link-out@example.com");
    const missing = id + 100000;
    for (const eventId of [id, missing]) {
      const res = await exports.default.fetch(`${ORIGIN}/host/events/${eventId}/upgrade`, { redirect: "manual" });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(`${ORIGIN}/login?next=${encodeURIComponent(`/host/events/${eventId}/upgrade`)}`);
      expect(await res.text()).not.toContain("Checkout party");
    }
    const login = await (await exports.default.fetch(`${ORIGIN}/login?next=${encodeURIComponent(`/host/events/${id}/upgrade`)}`)).text();
    expect(login).not.toContain("Checkout party");
    expect(login).toContain(`<input type="hidden" name="next" value="/host/events/${id}/upgrade">`);
  });

  it("gives another host 404 on the upgrade link", async () => {
    const { id } = await createFreeEvent("checkout-link-owner@example.com");
    const other = await signIn("checkout-link-other@example.com");
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/upgrade`, { headers: { cookie: other } });
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("Checkout party");
  });

  it("does not offer the upgrade on an event made before pricing", async () => {
    const host = await signIn("checkout-old@example.com");
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Old', '2099-06-01', ?, ?) RETURNING id")
      .bind("checkout-old@example.com", crypto.randomUUID().replace(/-/g, ""), Date.now())
      .first<{ id: number }>();
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}`, { headers: { cookie: host } })).text();
    expect(page).not.toContain('id="upgrade"');
    expect(page).not.toContain('id="upgrade-sheet"');
    const spy = stubStripe();
    expect((await upgrade(row!.id, host, "guests_25")).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("sends the host to a Stripe Checkout session for the chosen tier's price and this event", async () => {
    const { id, host } = await createFreeEvent("checkout-start@example.com");
    const spy = stubStripe();
    const res = await upgrade(id, host, "guests_500");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(CHECKOUT_URL);
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0]!;
    expect(String(url)).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(new Headers(init!.headers).get("authorization")).toBe("Bearer sk_test_stub");
    const sent = new URLSearchParams(String(init!.body));
    expect(sent.get("mode")).toBe("payment");
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("2299");
    expect(sent.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(sent.get("line_items[0][quantity]")).toBe("1");
    expect(sent.get("client_reference_id")).toBe(String(id));
    expect(sent.get("metadata[event_id]")).toBe(String(id));
    expect(sent.get("managed_payments[enabled]")).toBe("false");
    expect(sent.get("metadata[plan]")).toBe("guests_500");
    expect(sent.get("success_url")).toBe(`${ORIGIN}/host/events/${id}?checkout=done&tier=guests_500`);
    expect(sent.get("cancel_url")).toBe(`${ORIGIN}/host/events/${id}`);
    expect(await planOf(id)).toBe("free");
  });

  it("refuses an unknown tier without calling Stripe", async () => {
    const { id, host } = await createFreeEvent("checkout-unknown@example.com");
    const spy = stubStripe();
    for (const tier of ["free", "before_pricing", "guests_100", "guests_250", "guests_1000", ""]) {
      expect((await upgrade(id, host, tier)).status, tier).toBe(400);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("tells the host when Stripe can't be reached, and changes nothing", async () => {
    const { id, host } = await createFreeEvent("checkout-down@example.com");
    stubStripe(500);
    expect((await upgrade(id, host, "guests_25")).status).toBe(502);
    expect(await planOf(id)).toBe("free");
  });

  it("logs why Stripe refused to open Checkout, without the key or the host's email", async () => {
    const { id, host } = await createFreeEvent("checkout-refused@example.com");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = { type: "invalid_request_error", code: "email_invalid", message: "Invalid email address: checkout-refused@example.com" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ error }, { status: 400 }));
    expect((await upgrade(id, host, "guests_25")).status).toBe(502);
    expect(logged.mock.calls).toEqual([["checkout failed: status 400, type invalid_request_error, code email_invalid"]]);
  });

  it("logs when Stripe can't be reached at all", async () => {
    const { id, host } = await createFreeEvent("checkout-offline@example.com");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("connection lost"));
    expect((await upgrade(id, host, "guests_25")).status).toBe(502);
    expect(logged.mock.calls).toEqual([["checkout failed: connection lost"]]);
  });

  it("does not let another host or a guest start checkout for the event", async () => {
    const { id, token } = await createFreeEvent("checkout-owner@example.com");
    const other = await signIn("checkout-other@example.com");
    const spy = stubStripe();
    expect((await upgrade(id, other, "guests_25")).status).toBe(404);
    const guest = await upgrade(id, `guest_name=Ann; guest_id_${token}=a1a1a1a1-0000-0000-0000-000000000001`, "guests_25");
    expect(guest.status).toBe(302);
    expect(guest.headers.get("location")).toBe(`${ORIGIN}/login`);
    expect(spy).not.toHaveBeenCalled();
    expect(await planOf(id)).toBe("free");
  });

  it("says the payment is being confirmed on return, without marking the event paid", async () => {
    const { id, host } = await createFreeEvent("checkout-return@example.com");
    const back = await exports.default.fetch(`${ORIGIN}/host/events/${id}?checkout=done`, { headers: { cookie: host } });
    expect(back.status).toBe(200);
    const page = await back.text();
    expect(page).toContain('id="payment-confirming"');
    expect(page).toContain("Free · 0 of 10 guests");
    expect(await planOf(id)).toBe("free");
    const plain = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(plain).not.toContain('id="payment-confirming"');
  });
});

const WEBHOOK_SECRET = "whsec_test_stub";

async function stripeSignature(body: string, secret = WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  return `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function paidWebhook(eventId: number, plan: string, type = "checkout.session.completed", paymentStatus = "paid", amount = 249, sessionId = `cs_${eventId}_${plan}`) {
  return JSON.stringify({
    id: `evt_${eventId}_${plan}`,
    type,
    data: { object: { id: sessionId, amount_total: amount, payment_status: paymentStatus, metadata: { event_id: String(eventId), plan } } },
  });
}

function paidInWebhook(eventId: number, plan: string, amount: number, currency: string, sessionId: string) {
  const session = { id: sessionId, amount_total: amount, currency, payment_status: "paid", metadata: { event_id: String(eventId), plan } };
  return JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
}

type PaymentRow = { stripe_session_id: string; event_id: number; plan: string; amount: number; applied: number };

async function paymentsOf(eventId: number) {
  const rows = await env.DB.prepare("SELECT stripe_session_id, event_id, plan, amount, applied FROM payments WHERE event_id = ? ORDER BY created_at, rowid")
    .bind(eventId)
    .all<PaymentRow>();
  return rows.results;
}

async function sendWebhook(body: string, signature?: string | null) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const sig = signature === undefined ? await stripeSignature(body) : signature;
  if (sig !== null) headers["stripe-signature"] = sig;
  return exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers, body });
}

async function guest(token: string, name: string) {
  return `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}`;
}

let bytesCount = 0;
async function uploadPhoto(token: string, cookie: string) {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", 20 + ++bytesCount)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function heldOf(photoId: string) {
  return (await env.DB.prepare("SELECT held FROM photos WHERE id = ?").bind(photoId).first<{ held: number }>())!.held;
}

describe("the Stripe webhook", () => {
  it("upgrades the event when Stripe confirms the payment, and shows held photos to everyone", async () => {
    const { id, token, host } = await createFreeEvent("webhook-paid@example.com");
    stubStripe();
    const firstTen = await Promise.all(Array.from({ length: 10 }, (_, i) => guest(token, `First${i}`)));
    for (const cookie of firstTen) await uploadPhoto(token, cookie);
    const heldId = await uploadPhoto(token, await guest(token, "Late"));
    expect(await heldOf(heldId)).toBe(1);
    const grid = async () => (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: firstTen[0]! } })).text();
    expect(await grid()).not.toContain(heldId);

    const res = await sendWebhook(paidWebhook(id, "guests_25"));
    expect(res.status).toBe(204);
    expect(await planOf(id)).toBe("guests_25");
    expect(await heldOf(heldId)).toBe(0);
    expect(await grid()).toContain(heldId);
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(page).toContain("Paid · 11 of 25 guests");
    expect(page).not.toContain("Held for you");
    expect(page).not.toContain('<span class="title">Up to 25 guests</span>');
  });

  it("rejects a webhook with a missing, wrong or stale signature, and changes nothing", async () => {
    const { id, token } = await createFreeEvent("webhook-unsigned@example.com");
    stubStripe();
    for (let i = 0; i < 10; i++) await uploadPhoto(token, await guest(token, `G${i}`));
    const heldId = await uploadPhoto(token, await guest(token, "Late"));
    const body = paidWebhook(id, "guests_25");
    const stale = Math.floor(Date.now() / 1000) - 3600;
    for (const signature of [null, "", "v1=abc", "t=123", await stripeSignature(body, "whsec_other"), await stripeSignature(body, WEBHOOK_SECRET, stale), await stripeSignature(`${body} `)]) {
      expect((await sendWebhook(body, signature)).status, String(signature)).toBe(400);
    }
    expect(await planOf(id)).toBe("free");
    expect(await heldOf(heldId)).toBe(1);
  });

  it("upgrades once when Stripe sends the same payment twice", async () => {
    const { id, host } = await createFreeEvent("webhook-twice@example.com");
    const spy = stubStripe();
    const body = paidWebhook(id, "guests_50");
    expect((await sendWebhook(body)).status).toBe(204);
    const before = await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first();
    expect((await sendWebhook(body)).status).toBe(204);
    expect(await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first()).toEqual(before);
    expect(await planOf(id)).toBe("guests_50");
    expect(spy).not.toHaveBeenCalled();
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(page).toContain("Paid · 0 of 50 guests");
  });

  it("waits for a delayed payment to clear, then upgrades once", async () => {
    const { id } = await createFreeEvent("webhook-delayed@example.com");
    const delayed = (type: string, status: string) => paidWebhook(id, "guests_50", type, status, 749, "cs_delayed");
    expect((await sendWebhook(delayed("checkout.session.completed", "unpaid"))).status).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect((await sendWebhook(delayed("checkout.session.async_payment_failed", "unpaid"))).status).toBe(204);
    expect(await planOf(id)).toBe("free");
    const cleared = delayed("checkout.session.async_payment_succeeded", "paid");
    expect((await sendWebhook(cleared)).status).toBe(204);
    expect((await sendWebhook(cleared)).status).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    expect(await paymentsOf(id)).toEqual([{ stripe_session_id: "cs_delayed", event_id: id, plan: "guests_50", amount: 749, applied: 1 }]);
  });

  it("never moves an event down or off the before-pricing plan", async () => {
    const { id } = await createFreeEvent("webhook-down@example.com");
    expect((await sendWebhook(paidWebhook(id, "guests_500"))).status).toBe(204);
    expect((await sendWebhook(paidWebhook(id, "guests_25"))).status).toBe(204);
    expect(await planOf(id)).toBe("guests_500");
    const old = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('webhook-old@example.com', 'Old', '2099-06-01', ?, ?) RETURNING id")
      .bind(crypto.randomUUID().replace(/-/g, ""), Date.now())
      .first<{ id: number }>();
    expect((await sendWebhook(paidWebhook(old!.id, "guests_500"))).status).toBe(204);
    expect(await planOf(old!.id)).toBe("before_pricing");
  });

  it("ignores signed events that aren't a paid checkout for a known tier", async () => {
    const { id } = await createFreeEvent("webhook-other@example.com");
    for (const body of [
      paidWebhook(id, "guests_25", "checkout.session.expired"),
      paidWebhook(id, "guests_25", "checkout.session.completed", "unpaid"),
      paidWebhook(id, "guests_1000"),
      paidWebhook(id, "free"),
      "not json",
    ]) {
      expect((await sendWebhook(body)).status, body).toBe(204);
    }
    expect(await planOf(id)).toBe("free");
  });

  it("keeps holding photos of guests who are still past the new tier", async () => {
    const { id } = await createFreeEvent("webhook-tier@example.com");
    const guests = Array.from({ length: 26 }, () => crypto.randomUUID());
    for (const [i, gid] of guests.entries()) {
      await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, gid, Date.now() + i).run();
    }
    const photoOf = async (gid: string) => {
      const photoId = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, held) VALUES (?, ?, 'G', 'image/jpeg', ?, ?, 1)")
        .bind(photoId, id, Date.now(), gid)
        .run();
      return photoId;
    };
    const eleventh = await photoOf(guests[10]!);
    const twentySixth = await photoOf(guests[25]!);
    expect((await sendWebhook(paidWebhook(id, "guests_25"))).status).toBe(204);
    expect(await heldOf(eleventh)).toBe(0);
    expect(await heldOf(twentySixth)).toBe(1);
    expect((await sendWebhook(paidWebhook(id, "guests_50"))).status).toBe(204);
    expect(await heldOf(twentySixth)).toBe(0);
  });

  it("shows the photos of guests past 500 once the event moves up to the biggest size", async () => {
    const { id } = await createFreeEvent("webhook-biggest@example.com");
    const guests = Array.from({ length: 501 }, (_, i) => `biggest-${i}`);
    await env.DB.batch(guests.map((gid, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, gid, Date.now() + i)));
    const photoId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, held) VALUES (?, ?, 'G', 'image/jpeg', ?, ?, 1)")
      .bind(photoId, id, Date.now(), guests[500]!)
      .run();
    expect((await sendWebhook(paidWebhook(id, "guests_500"))).status).toBe(204);
    expect(await heldOf(photoId)).toBe(0);
  });
});

async function setPlan(id: number, plan: string) {
  await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();
}

function tiersOn(page: string) {
  return [...page.matchAll(/<span class="title">((?:Up to|Over) \d+) guests<\/span><span class="price">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
}

describe("upgrading a paid event", () => {
  it("offers only the bigger tiers, each priced at the difference", async () => {
    const { id, host } = await createFreeEvent("paid-tiers@example.com");
    await setPlan(id, "guests_25");
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(page).toContain('id="upgrade"');
    expect(page).toContain("From $5.00");
    expect(tiersOn(page)).toEqual([
      ["Up to 50", "$5.00"],
      ["Over 50", "$20.50"],
    ]);
  });

  it("charges only the difference at checkout, then moves the event up and releases held photos", async () => {
    const { id, host } = await createFreeEvent("paid-difference@example.com");
    await setPlan(id, "guests_25");
    const guests = Array.from({ length: 26 }, () => crypto.randomUUID());
    for (const [i, gid] of guests.entries()) {
      await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, gid, Date.now() + i).run();
    }
    const heldId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, held) VALUES (?, ?, 'G', 'image/jpeg', ?, ?, 1)")
      .bind(heldId, id, Date.now(), guests[25]!)
      .run();

    const spy = stubStripe();
    const res = await upgrade(id, host, "guests_500");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(CHECKOUT_URL);
    const sent = new URLSearchParams(String(spy.mock.calls[0]![1]!.body));
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("2050");
    expect(sent.get("metadata[plan]")).toBe("guests_500");
    expect(await planOf(id)).toBe("guests_25");
    expect(await heldOf(heldId)).toBe(1);

    expect((await sendWebhook(paidWebhook(id, "guests_500"))).status).toBe(204);
    expect(await planOf(id)).toBe("guests_500");
    expect(await heldOf(heldId)).toBe(0);
  });

  it("refuses the current tier or a smaller one without calling Stripe", async () => {
    const { id, host } = await createFreeEvent("paid-same@example.com");
    await setPlan(id, "guests_50");
    const spy = stubStripe();
    for (const tier of ["guests_25", "guests_50"]) {
      expect((await upgrade(id, host, tier)).status, tier).toBe(400);
    }
    expect(spy).not.toHaveBeenCalled();
    expect(await planOf(id)).toBe("guests_50");
  });

  it("shows how many photos each tier holds, from the limits uploads enforce, and says upgrading adds photo room", async () => {
    const photosOf = (page: string) => [...page.matchAll(/<span class="photos">([^<]+)<\/span>/g)].map((m) => m[1]);
    const { id, host } = await createFreeEvent("photo-tiers@example.com");
    const free = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(photosOf(free)).toEqual(["2,500 photos", "5,000 photos", "The most room for photos"]);
    expect(PAID_TIERS.map((tier) => PHOTO_LIMITS[tier.plan])).toEqual([2500, 5000, 50000]);
    await setPlan(id, "guests_50");
    const paid = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(photosOf(paid)).toEqual(["The most room for photos"]);
    expect(paid).toContain("Make room for more guests and more photos.");
  });

  it("offers no upgrade on an event of over 50 guests", async () => {
    const { id, host } = await createFreeEvent("paid-top@example.com");
    await setPlan(id, "guests_500");
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(page).not.toContain('id="upgrade"');
    expect(page).not.toContain('id="upgrade-sheet"');
    const spy = stubStripe();
    expect((await upgrade(id, host, "guests_500")).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("coming back from Stripe", () => {
  const returnPage = async (id: number, host: string, tier: string) =>
    (await exports.default.fetch(`${ORIGIN}/host/events/${id}?checkout=done&tier=${tier}`, { headers: { cookie: host } })).text();

  it("says the event is upgraded once the payment is applied, and only then", async () => {
    const { id, host } = await createFreeEvent("return-first@example.com");
    const waiting = await returnPage(id, host, "guests_25");
    expect(waiting).toContain('id="payment-confirming"');
    expect(waiting).not.toContain('id="payment-done"');
    await sendWebhook(paidWebhook(id, "guests_25"));
    const upgraded = await returnPage(id, host, "guests_25");
    expect(upgraded).toContain("Your event now has room for 25 guests.");
    expect(upgraded).not.toContain('id="payment-confirming"');
  });

  it("keeps waiting while a paid event's move to a bigger tier is unpaid", async () => {
    const { id, host } = await createFreeEvent("return-second@example.com");
    await sendWebhook(paidWebhook(id, "guests_25"));
    expect(await returnPage(id, host, "guests_50")).toContain('id="payment-confirming"');
    await sendWebhook(paidWebhook(id, "guests_50", undefined, undefined, 500));
    expect(await returnPage(id, host, "guests_50")).toContain("Your event now has room for 50 guests.");
  });

  it("thanks the host of the biggest tier, with nothing left to upgrade to", async () => {
    const { id, host } = await createFreeEvent("return-biggest@example.com");
    await sendWebhook(paidWebhook(id, "guests_500", undefined, undefined, 2299));
    const page = await returnPage(id, host, "guests_500");
    expect(page).toContain("Your event now has room for over 50 guests.");
    expect(page).not.toContain('id="upgrade"');
  });
});

describe("recording Stripe payments", () => {
  it("keeps only the session, event, plan, amount, currency, whether it applied and when, with no email or card data", async () => {
    const columns = await env.DB.prepare("SELECT name FROM pragma_table_info('payments') ORDER BY cid").all<{ name: string }>();
    expect(columns.results.map(({ name }) => name)).toEqual(["stripe_session_id", "event_id", "plan", "amount", "applied", "created_at", "currency"]);
  });

  it("records a payment that moved the plan as applied, without logging it", async () => {
    const { id } = await createFreeEvent("payments-applied@example.com");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await sendWebhook(paidWebhook(id, "guests_50", undefined, undefined, 749, "cs_applied"))).status).toBe(204);
    expect(await paymentsOf(id)).toEqual([{ stripe_session_id: "cs_applied", event_id: id, plan: "guests_50", amount: 749, applied: 1 }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("records a second payment for a lower tier as not applied, leaves the plan, and logs it", async () => {
    const { id } = await createFreeEvent("payments-lower@example.com");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await sendWebhook(paidWebhook(id, "guests_50", undefined, undefined, 749, "cs_lower_first"))).status).toBe(204);
    expect((await sendWebhook(paidWebhook(id, "guests_25", undefined, undefined, 249, "cs_lower_second"))).status).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    expect(await paymentsOf(id)).toEqual([
      { stripe_session_id: "cs_lower_first", event_id: id, plan: "guests_50", amount: 749, applied: 1 },
      { stripe_session_id: "cs_lower_second", event_id: id, plan: "guests_25", amount: 249, applied: 0 },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toBe(`payment cs_lower_second for event ${id} paid $2.49 for guests_25, but the plan stayed guests_50`);
  });

  it("records and logs an upgrade paid at the full price when only the difference was due", async () => {
    const { id } = await createFreeEvent("payments-overpaid@example.com");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await sendWebhook(paidWebhook(id, "guests_25", undefined, undefined, 249, "cs_over_first"))).status).toBe(204);
    expect((await sendWebhook(paidWebhook(id, "guests_50", undefined, undefined, 749, "cs_over_second"))).status).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    expect((await paymentsOf(id)).map(({ stripe_session_id, applied }) => [stripe_session_id, applied])).toEqual([
      ["cs_over_first", 1],
      ["cs_over_second", 1],
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toBe(`payment cs_over_second for event ${id} paid $7.49 for guests_50, more than the $5.00 due from guests_25`);
  });

  it("keeps one row and logs once when Stripe resends the same session", async () => {
    const { id } = await createFreeEvent("payments-resent@example.com");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await setPlan(id, "guests_100");
    const body = paidWebhook(id, "guests_50", undefined, undefined, 749, "cs_resent");
    expect((await sendWebhook(body)).status).toBe(204);
    expect((await sendWebhook(body)).status).toBe(204);
    expect(await paymentsOf(id)).toEqual([{ stripe_session_id: "cs_resent", event_id: id, plan: "guests_50", amount: 749, applied: 0 }]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("records a payment in pounds with its currency, and checks it against the price in pounds", async () => {
    const { id } = await createFreeEvent("payments-pounds@example.com");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await sendWebhook(paidInWebhook(id, "guests_25", 199, "gbp", "cs_gbp_first"))).status).toBe(204);
    expect((await sendWebhook(paidInWebhook(id, "guests_50", 599, "gbp", "cs_gbp_second"))).status).toBe(204);
    expect(await planOf(id)).toBe("guests_50");
    const currencies = await env.DB.prepare("SELECT stripe_session_id, currency FROM payments WHERE event_id = ? ORDER BY stripe_session_id").bind(id).all();
    expect(currencies.results).toEqual([
      { stripe_session_id: "cs_gbp_first", currency: "gbp" },
      { stripe_session_id: "cs_gbp_second", currency: "gbp" },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toBe(`payment cs_gbp_second for event ${id} paid £5.99 for guests_50, more than the £4.00 due from guests_25`);
  });

  it("records a payment without a currency as US dollars", async () => {
    const { id } = await createFreeEvent("payments-no-currency@example.com");
    expect((await sendWebhook(paidWebhook(id, "guests_25", undefined, undefined, 249, "cs_no_currency"))).status).toBe(204);
    expect(await env.DB.prepare("SELECT currency FROM payments WHERE event_id = ?").bind(id).first()).toEqual({ currency: "usd" });
  });

  it("ignores a payment in a currency the app never charges in", async () => {
    const { id } = await createFreeEvent("payments-yen@example.com");
    expect((await sendWebhook(paidInWebhook(id, "guests_25", 400, "jpy", "cs_jpy"))).status).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(await paymentsOf(id)).toEqual([]);
  });

  it("ignores a paid checkout without a session id or a whole amount", async () => {
    const { id } = await createFreeEvent("payments-malformed@example.com");
    const withSession = (object: Record<string, unknown>) =>
      JSON.stringify({ type: "checkout.session.completed", data: { object: { payment_status: "paid", metadata: { event_id: String(id), plan: "guests_25" }, ...object } } });
    for (const body of [withSession({ amount_total: 249 }), withSession({ id: "cs_no_amount" }), withSession({ id: "cs_cents", amount_total: 2.49 }), withSession({ id: 7, amount_total: 249 })]) {
      expect((await sendWebhook(body)).status, body).toBe(204);
    }
    expect(await planOf(id)).toBe("free");
    expect(await paymentsOf(id)).toEqual([]);
  });
});

describe("a webhook the app has to be careful with", () => {
  it("logs a payment for an event that has since been deleted, so it can be refunded", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await sendWebhook(paidWebhook(999_999, "guests_25"))).status).toBe(204);
    expect(warn.mock.calls).toEqual([["payment cs_999999_guests_25 for event 999999 paid $2.49 for guests_25, but the event no longer exists"]]);
  });

  it("accepts any one good signature, as Stripe sends two while a secret is being changed", async () => {
    const { id } = await createFreeEvent("webhook-rotated@example.com");
    const body = paidWebhook(id, "guests_25");
    const [timestamp, good] = (await stripeSignature(body)).split(",");
    expect((await sendWebhook(body, `${timestamp},v1=not-hex,v1=${"0".repeat(64)}`)).status).toBe(400);
    expect(await planOf(id)).toBe("free");
    expect((await sendWebhook(body, `${timestamp},v1=not-hex,v1=${"0".repeat(64)},${good}`)).status).toBe(204);
    expect(await planOf(id)).toBe("guests_25");
  });
});

it("ignores a payment whose event number isn't a whole number, rather than guessing which event it was", async () => {
  const { id } = await createFreeEvent("webhook-odd-id@example.com");
  for (const eventId of [`${id}abc`, `x${id}`, `${id}.0`, "-1", ""]) {
    const session = { id: `cs_odd_${eventId}`, amount_total: 249, currency: "usd", payment_status: "paid", metadata: { event_id: eventId, plan: "guests_25" } };
    expect((await sendWebhook(JSON.stringify({ type: "checkout.session.completed", data: { object: session } }))).status).toBe(204);
  }
  expect(await planOf(id)).toBe("free");
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM payments WHERE stripe_session_id LIKE 'cs_odd_%'").first("n")).toBe(0);
});
