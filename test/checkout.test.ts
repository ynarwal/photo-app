import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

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
    body: new URLSearchParams({ name: "Checkout party", date: "2099-08-01" }),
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
  it("shows the host every paid tier with its guest limit and price", async () => {
    const { id, host } = await createFreeEvent("checkout-tiers@example.com");
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
    expect(page).toContain('id="upgrade"');
    const tiers = [...page.matchAll(/<span class="title">Up to (\d+) guests<\/span><span class="price">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
    expect(tiers).toEqual([
      ["25", "$2.49"],
      ["50", "$7.49"],
      ["100", "$17.49"],
      ["250", "$44.99"],
      ["500", "$69.99"],
    ]);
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
    const res = await upgrade(id, host, "guests_100");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(CHECKOUT_URL);
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0]!;
    expect(String(url)).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(new Headers(init!.headers).get("authorization")).toBe("Bearer sk_test_stub");
    const sent = new URLSearchParams(String(init!.body));
    expect(sent.get("mode")).toBe("payment");
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("1749");
    expect(sent.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(sent.get("line_items[0][quantity]")).toBe("1");
    expect(sent.get("client_reference_id")).toBe(String(id));
    expect(sent.get("metadata[event_id]")).toBe(String(id));
    expect(sent.get("metadata[plan]")).toBe("guests_100");
    expect(sent.get("success_url")).toBe(`${ORIGIN}/host/events/${id}?checkout=done`);
    expect(sent.get("cancel_url")).toBe(`${ORIGIN}/host/events/${id}`);
    expect(await planOf(id)).toBe("free");
  });

  it("refuses an unknown tier without calling Stripe", async () => {
    const { id, host } = await createFreeEvent("checkout-unknown@example.com");
    const spy = stubStripe();
    for (const tier of ["free", "before_pricing", "guests_1000", ""]) {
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
