import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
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
    expect(PACK.saved.usd).toBe(PACK.events * single.prices.usd - PACK.prices.usd);
    expect(PACK.saved.usd).toBeGreaterThan(0);
  });

  it("shows what is in the pack and what it saves", async () => {
    const page = await pageText("/host/packs", await signIn("pack-page@example.com"));
    expect(page).toMatch(/5 events for \$\s*179/);
    expect(page).toContain("room for 250 guests");
    expect(page).toContain("$45.95");
    expect(page).toContain("pack-page@example.com");
    expect(page).not.toContain('id="pack-left"');
  });

  it("says unused events never expire, without contradicting itself", async () => {
    const page = await pageText("/host/packs", await signIn("pack-expiry@example.com"));
    expect(page).toContain("Pay once, on Stripe. Unused events never expire, and they belong to pack-expiry@example.com.");
    expect(page).not.toContain("never expire until");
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

async function createEvent(email: string, cookie: string) {
  await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Gala", date: "2099-08-01" }) });
  return (await env.DB.prepare("SELECT id FROM events WHERE host_email = ? ORDER BY id DESC").bind(email).first<{ id: number }>())!.id;
}

function usePrepaid(id: number, cookie: string, tier: string = PACK.tier.plan) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/use-prepaid`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ tier }) });
}

function useForm(id: number, plan: string) {
  return `<form method="post" action="/host/events/${id}/use-prepaid" class="prepaid"><input type="hidden" name="tier" value="${plan}">`;
}

function giveCredit(email: string, plan: string, sessionId: string) {
  return env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, 1, ?, ?, 0)").bind(sessionId, email, plan).run();
}

async function eventRow(id: number) {
  return (await env.DB.prepare("SELECT plan, expires_at - created_at AS lifetime FROM events WHERE id = ?").bind(id).first())!;
}

async function usedBy(email: string) {
  return (await creditsOf(email)).filter((credit) => credit.used_at !== null).map((credit) => credit.event_id);
}

async function hostWithPack(name: string) {
  const email = `${name}@example.com`;
  const host = await signIn(email);
  await sendWebhook(packWebhook(email, `cs_${name}`));
  return { email, host, id: await createEvent(email, host) };
}

describe("using a prepaid event", () => {
  it("upgrades the event for a year, shows held photos that now fit and takes one credit", async () => {
    const { email, host, id } = await hostWithPack("use-one");
    for (let i = 0; i < 11; i++) await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `guest-${i}`, i).run();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, held) VALUES ('use-one-held', ?, 'Late', 'image/jpeg', 0, 'guest-10', 1)").bind(id).run();
    expect(await pageText(`/host/events/${id}/upgrade`, host)).toContain("Use 1 of your 5 prepaid events");

    const res = await usePrepaid(id, host);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}?checkout=prepaid`);
    expect(await eventRow(id)).toEqual({ plan: "guests_250", lifetime: 365 * 24 * 60 * 60 * 1000 });
    expect(await env.DB.prepare("SELECT held FROM photos WHERE id = 'use-one-held'").first()).toEqual({ held: 0 });
    expect(await usedBy(email)).toEqual([id]);
    const page = await pageText(`/host/events/${id}?checkout=prepaid`, host);
    expect(page).toContain("You used a prepaid event. Your event now has room for 250 guests.");
    expect(page).not.toContain("/use-prepaid");
    expect(await pageText("/host/packs", host)).toContain("<b>4</b> of 5 prepaid events left");
  });

  it("takes one credit when the host taps twice at once", async () => {
    const { email, host, id } = await hostWithPack("use-twice");
    const both = await Promise.all([usePrepaid(id, host), usePrepaid(id, host)]);
    expect(both.some((res) => res.status === 303)).toBe(true);
    expect(await usedBy(email)).toEqual([id]);
    expect((await usePrepaid(id, host)).status).toBe(400);
    expect(await usedBy(email)).toEqual([id]);
  });

  it("gives the last credit to only one of two events", async () => {
    const { email, host, id } = await hostWithPack("use-last");
    const other = await createEvent(email, host);
    await env.DB.prepare("DELETE FROM pack_credits WHERE buyer_email = ? AND number > 1").bind(email).run();
    const statuses = (await Promise.all([usePrepaid(id, host), usePrepaid(other, host)])).map((res) => res.status);
    expect(statuses.sort()).toEqual([303, 400]);
    expect([(await eventRow(id)).plan, (await eventRow(other)).plan].sort()).toEqual(["free", "guests_250"]);
  });

  it("refuses a host with no credits, and never spends another host's", async () => {
    const { email } = await hostWithPack("use-owner");
    const other = await signIn("use-other@example.com");
    const id = await createEvent("use-other@example.com", other);
    const res = await usePrepaid(id, other);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("You have no prepaid events left.");
    expect((await eventRow(id)).plan).toBe("free");
    expect(await usedBy(email)).toEqual([]);
    expect(await pageText(`/host/events/${id}/upgrade`, other)).not.toContain("prepaid event");
  });

  it("works on a smaller paid event, then charges the usual difference for 500 guests", async () => {
    const { email, host, id } = await hostWithPack("use-bigger");
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    expect((await usePrepaid(id, host)).status).toBe(303);
    expect(await usedBy(email)).toEqual([id]);
    expect(await pageText(`/host/events/${id}`, host)).toContain('<span class="title">Up to 500 guests</span><span class="price">$25.00</span>');
  });

  it("leaves bigger events and events made before pricing alone", async () => {
    const { email, host, id } = await hostWithPack("use-not");
    for (const plan of ["guests_250", "guests_500", "before_pricing"]) {
      await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();
      expect((await usePrepaid(id, host)).status, plan).toBe(400);
      expect((await eventRow(id)).plan).toBe(plan);
    }
    expect(await usedBy(email)).toEqual([]);
  });

  it("doesn't give the credit back when the event is deleted", async () => {
    const { email, host, id } = await hostWithPack("use-deleted");
    await usePrepaid(id, host);
    await env.DB.prepare("UPDATE events SET expires_at = 1 WHERE id = ?").bind(id).run();
    await runExpiry(env);
    expect(await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(id).first()).toBeNull();
    expect(await usedBy(email)).toEqual([id]);
    expect(await pageText("/host/packs", host)).toContain("<b>4</b> of 5 prepaid events left");
  });
});

function saveLogo(cookie: string, bytes: number[], type = "image/png") {
  const body = new FormData();
  body.append("logo", new File([new Uint8Array(bytes)], "logo.png", { type }));
  return exports.default.fetch(`${ORIGIN}/host/packs/logo`, { method: "POST", redirect: "manual", headers: { cookie }, body });
}

function pickColour(cookie: string, colour: string) {
  return exports.default.fetch(`${ORIGIN}/host/packs/colour`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ colour }) });
}

async function savedLogo(email: string) {
  return (await env.DB.prepare("SELECT logo FROM host_brands WHERE email = ?").bind(email).first<{ logo: string | null }>())?.logo ?? null;
}

async function brandingOf(id: number) {
  const row = (await env.DB.prepare("SELECT logo, wrapper FROM events WHERE id = ?").bind(id).first<{ logo: string | null; wrapper: string }>())!;
  const file = row.logo ? await env.PHOTOS.get(`events/${id}/logo/${row.logo}`) : null;
  return { wrapper: row.wrapper, type: file?.httpMetadata?.contentType, bytes: file ? [...new Uint8Array(await file.arrayBuffer())] : null };
}

describe("using a credit at its own tier", () => {
  it("offers a 100-guest credit on the sheet and moves a free event to 100 guests with it", async () => {
    const email = "tier-hundred@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await giveCredit(email, "guests_100", "cs_hundred");
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    expect(sheet).toContain(useForm(id, "guests_100"));
    expect(sheet).toContain("room for 100 guests");
    expect(sheet).toContain("Use your last prepaid event");

    const res = await usePrepaid(id, host, "guests_100");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}?checkout=prepaid`);
    expect(await eventRow(id)).toEqual({ plan: "guests_100", lifetime: 365 * 24 * 60 * 60 * 1000 });
    expect(await usedBy(email)).toEqual([id]);
    expect(await pageText(`/host/events/${id}?checkout=prepaid`, host)).toContain("You used a prepaid event. Your event now has room for 100 guests.");
  });

  it("refuses an event already at or above the credit's tier, and keeps the credit", async () => {
    const email = "tier-too-big@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await giveCredit(email, "guests_100", "cs_too_big");
    for (const plan of ["guests_100", "guests_250"]) {
      await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();
      const res = await usePrepaid(id, host, "guests_100");
      expect(res.status, plan).toBe(400);
      expect(await res.text()).toBe("This event already has room for 100 guests or more.");
      expect((await eventRow(id)).plan).toBe(plan);
    }
    expect(await usedBy(email)).toEqual([]);
  });

  it("refuses a tier the host has no credit for, and a tier that isn't one", async () => {
    const { email, host, id } = await hostWithPack("tier-none");
    const none = await usePrepaid(id, host, "guests_100");
    expect(none.status).toBe(400);
    expect(await none.text()).toBe("You have no prepaid events left.");
    for (const tier of ["free", "guests_1000", ""]) {
      const res = await usePrepaid(id, host, tier);
      expect(res.status, tier).toBe(400);
      expect(await res.text()).toBe("Please pick which prepaid event to use.");
    }
    expect((await eventRow(id)).plan).toBe("free");
    expect(await usedBy(email)).toEqual([]);
  });

  it("spends only the tier picked, and lists each tier the host holds above the event", async () => {
    const { email, host, id } = await hostWithPack("tier-both");
    await giveCredit(email, "guests_100", "cs_tier_both_gift");
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    expect(sheet).toContain("Use your last prepaid event for 100 guests");
    expect(sheet).toContain("Use 1 of your 5 prepaid events for 250 guests");
    expect(sheet.indexOf(useForm(id, "guests_100"))).toBeGreaterThan(-1);
    expect(sheet.indexOf(useForm(id, "guests_100"))).toBeLessThan(sheet.indexOf(useForm(id, "guests_250")));

    expect((await usePrepaid(id, host, "guests_100")).status).toBe(303);
    const used = (await creditsOf(email)).filter((credit) => credit.used_at !== null).map((credit) => credit.plan);
    expect(used).toEqual(["guests_100"]);
    const after = await pageText(`/host/events/${id}`, host);
    expect(after).toContain(useForm(id, "guests_250"));
    expect(after).toContain("Use 1 of your 5 prepaid events</button>");
    expect(after).not.toContain(useForm(id, "guests_100"));
    expect((await usePrepaid(id, host)).status).toBe(303);
    expect((await eventRow(id)).plan).toBe("guests_250");
  });
});

describe("a pack host's logo and colour", () => {
  it("is saved once, then copied onto each event a prepaid event is used on", async () => {
    const { email, host, id } = await hostWithPack("brand-copy");
    expect((await saveLogo(host, [1, 2, 3])).status).toBe(303);
    expect((await pickColour(host, "plum")).status).toBe(303);
    const page = await pageText("/host/packs", host);
    expect(page).toContain(`/host/packs/logo/${await savedLogo(email)}`);
    expect(page).toContain('value="plum" aria-pressed="true"');
    const other = await createEvent(email, host);
    await usePrepaid(id, host);
    await usePrepaid(other, host);
    for (const event of [id, other]) expect(await brandingOf(event)).toEqual({ wrapper: "plum", type: "image/png", bytes: [1, 2, 3] });

    await saveLogo(host, [9]);
    expect((await brandingOf(id)).bytes).toEqual([1, 2, 3]);
  });

  it("serves the saved logo to its host, and drops the old file when it is replaced or removed", async () => {
    const { email, host } = await hostWithPack("brand-replace");
    await saveLogo(host, [1]);
    const first = (await savedLogo(email))!;
    expect((await exports.default.fetch(`${ORIGIN}/host/packs/logo/${first}`, { headers: { cookie: host } })).headers.get("content-type")).toBe("image/png");
    await saveLogo(host, [2]);
    const second = (await savedLogo(email))!;
    expect(await env.PHOTOS.head(`brands/${first}`)).toBeNull();
    expect((await exports.default.fetch(`${ORIGIN}/host/packs/logo/${first}`, { headers: { cookie: host } })).status).toBe(404);
    await exports.default.fetch(`${ORIGIN}/host/packs/logo/remove`, { method: "POST", redirect: "manual", headers: { cookie: host } });
    expect(await savedLogo(email)).toBeNull();
    expect(await env.PHOTOS.head(`brands/${second}`)).toBeNull();
  });

  it("leaves the logo and colour the host already chose for an event", async () => {
    const { host, id } = await hostWithPack("brand-own");
    await saveLogo(host, [1]);
    await pickColour(host, "plum");
    const own = "e1".repeat(16);
    await env.PHOTOS.put(`events/${id}/logo/${own}`, new Uint8Array([7]), { httpMetadata: { contentType: "image/gif" } });
    await env.DB.prepare("UPDATE events SET plan = 'guests_25', logo = ?, wrapper = 'forest' WHERE id = ?").bind(own, id).run();
    await usePrepaid(id, host);
    expect(await brandingOf(id)).toEqual({ wrapper: "forest", type: "image/gif", bytes: [7] });
    expect((await env.PHOTOS.list({ prefix: `events/${id}/logo/` })).objects).toHaveLength(1);
  });

  it("changes nothing on the event when nothing is saved", async () => {
    const { host, id } = await hostWithPack("brand-none");
    await usePrepaid(id, host);
    expect(await brandingOf(id)).toEqual({ wrapper: "cobalt", type: undefined, bytes: null });
  });

  it("still upgrades the event when the logo can't be copied, and logs why", async () => {
    const { host, id } = await hostWithPack("brand-broken");
    await saveLogo(host, [1]);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(env.PHOTOS, "put").mockRejectedValue(new Error("storage is down"));
    expect((await usePrepaid(id, host)).status).toBe(303);
    expect((await eventRow(id)).plan).toBe("guests_250");
    expect(logged.mock.calls).toEqual([[`branding event ${id} failed: storage is down`]]);
  });

  it("refuses a file that isn't an image, and an unknown colour", async () => {
    const { email, host } = await hostWithPack("brand-bad");
    expect((await saveLogo(host, [1], "image/svg+xml")).status).toBe(415);
    expect((await pickColour(host, "neon")).status).toBe(400);
    expect(await savedLogo(email)).toBeNull();
  });
});
