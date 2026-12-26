import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
import { PACK_COUNTS, packCost, parsePack } from "../src/features/plans/packs";
import { BIG_TIER, PAID_TIERS, price } from "../src/features/plans/tiers";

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
    const { total, saved } = packCost(parsePack("5", "guests_500")!, "usd");
    expect(saved).toBe(5 * BIG_TIER.prices.usd - total);
    expect(saved).toBeGreaterThan(0);
  });

  it("offers every count and size, each with the price Checkout charges and what it saves", async () => {
    const page = await pageText("/host/packs", await signIn("pack-page@example.com"));
    const radios = (name: string) => [...page.matchAll(new RegExp(`<input type="radio" name="${name}" value="([^"]+)"( checked)?`, "g"))].map(([, value, checked]) => ({ value, isChecked: checked !== undefined }));
    expect(radios("events")).toEqual(PACK_COUNTS.map((count) => ({ value: String(count), isChecked: count === 5 })));
    expect(radios("tier")).toEqual(PAID_TIERS.map(({ plan }) => ({ value: plan, isChecked: plan === "guests_500" })));
    for (const events of PACK_COUNTS) {
      const quotes = PAID_TIERS.map((tier) => {
        const { each, total, saved } = packCost({ events, tier }, "usd");
        return `<p class="quote of-${tier.plan}"><b>${price(total, "usd")}</b> <span>once. That’s ${price(each, "usd")} an event, and you save ${price(saved, "usd")}.</span></p>`;
      });
      expect(page).toContain(`<div class="count of-${events}">${quotes.join("")}</div>`);
      expect(page).toContain(`<span class="count of-${events}">${events}</span>`);
    }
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
    const res = await exports.default.fetch(`${ORIGIN}/host/packs`, { method: "POST", redirect: "manual", headers: { cookie: await signIn("pack-buy@example.com") }, body: new URLSearchParams({ events: "10", tier: "guests_500", amount: "1", total: "1" }) });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(CHECKOUT_URL);
    const sent = new URLSearchParams(String(spy.mock.calls[0]![1]!.body));
    expect(sent.get("mode")).toBe("payment");
    expect(sent.get("line_items[0][price_data][unit_amount]")).toBe("12640");
    expect(sent.get("line_items[0][price_data][product_data][name]")).toBe("Pack of 10 photo events for over 50 guests each");
    expect(sent.get("customer_email")).toBe("pack-buy@example.com");
    expect(sent.get("metadata[kind]"), "a Worker from before sizes adds nothing for a kind it doesn't know").toBe("sized_pack");
    expect(sent.get("metadata[events]")).toBe("10");
    expect(sent.get("metadata[plan]")).toBe("guests_500");
    expect(sent.get("managed_payments[enabled]")).toBe("false");
    expect(sent.get("metadata[host_email]")).toBe("pack-buy@example.com");
    expect(sent.get("success_url")).toBe(`${ORIGIN}/host/packs?bought={CHECKOUT_SESSION_ID}`);
    expect(await creditsOf("pack-buy@example.com")).toEqual([]);
  });

  it("tells the host when Stripe can't open the payment page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    const res = await exports.default.fetch(`${ORIGIN}/host/packs`, { method: "POST", headers: { cookie: await signIn("pack-down@example.com") }, body: new URLSearchParams({ events: "5", tier: "guests_500" }) });
    expect(res.status).toBe(502);
    expect(await res.text()).toContain('href="/host/packs"');
  });

  it.each([
    ["neither, as from a page opened before sizes were sold", {}],
    ["no size", { events: "5" }],
    ["no count", { tier: "guests_500" }],
    ["a count that isn't sold", { events: "11", tier: "guests_500" }],
    ["a size no longer sold", { events: "5", tier: "guests_100" }],
    ["the free size", { events: "5", tier: "free" }],
  ])("refuses a form with %s, without calling Stripe", async (_, fields) => {
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await exports.default.fetch(`${ORIGIN}/host/packs`, { method: "POST", redirect: "manual", headers: { cookie: await signIn("pack-refused@example.com") }, body: new URLSearchParams(fields) });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("Please reload the page, then pick how many events you want and how many guests each one is for.");
    expect(spy).not.toHaveBeenCalled();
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

function usePrepaid(id: number, cookie: string, tier = "guests_500") {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/use-prepaid`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ tier }) });
}

function useForm(id: number, plan: string) {
  return `<form method="post" action="/host/events/${id}/use-prepaid" class="prepaid"><input type="hidden" name="tier" value="${plan}">`;
}

function spendRow(id: number, plan: string, cost: string) {
  return new RegExp(`action="/host/events/${id}/use-prepaid"><input type="hidden" name="tier" value="${plan}"><button type="submit" class="tier"><span class="title">[^<]*</span><span class="price use">${cost}<`);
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
    expect(await eventRow(id)).toEqual({ plan: "guests_500", lifetime: 365 * 24 * 60 * 60 * 1000 });
    expect(await env.DB.prepare("SELECT held FROM photos WHERE id = 'use-one-held'").first()).toEqual({ held: 0 });
    expect(await usedBy(email)).toEqual([id]);
    const page = await pageText(`/host/events/${id}?checkout=prepaid`, host);
    expect(page).toContain("You used a prepaid event. Your event now has room for over 50 guests.");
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
    expect([(await eventRow(id)).plan, (await eventRow(other)).plan].sort()).toEqual(["free", "guests_500"]);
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

  it("works on a smaller paid event, then charges the usual difference for over 50 guests", async () => {
    const { email, host, id } = await hostWithPack("use-bigger");
    await env.DB.prepare("DELETE FROM pack_credits WHERE buyer_email = ?").bind(email).run();
    await giveCredit(email, "guests_50", "cs_use_bigger_fifty");
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    expect((await usePrepaid(id, host, "guests_50")).status).toBe(303);
    expect(await usedBy(email)).toEqual([id]);
    expect(await pageText(`/host/events/${id}`, host)).toContain('<span class="title">Over 50 guests</span><span class="price">$15.50</span>');
  });

  it("leaves bigger events and events made before pricing alone", async () => {
    const { email, host, id } = await hostWithPack("use-not");
    for (const plan of ["guests_100", "guests_250", "guests_500", "before_pricing"]) {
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

describe("using a credit at its own tier", () => {
  it("offers a 50-guest credit on the sheet and moves a free event to 50 guests with it", async () => {
    const email = "tier-fifty@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await giveCredit(email, "guests_50", "cs_fifty");
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    expect(sheet).toContain(useForm(id, "guests_50"));
    expect(sheet).toContain("room for 50 guests");
    expect(sheet).toContain("Use your last prepaid event");

    const res = await usePrepaid(id, host, "guests_50");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}?checkout=prepaid`);
    expect(await eventRow(id)).toEqual({ plan: "guests_50", lifetime: 365 * 24 * 60 * 60 * 1000 });
    expect(await usedBy(email)).toEqual([id]);
    expect(await pageText(`/host/events/${id}?checkout=prepaid`, host)).toContain("You used a prepaid event. Your event now has room for 50 guests.");
  });

  it("refuses an event already at or above the credit's tier, and keeps the credit", async () => {
    const email = "tier-too-big@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await giveCredit(email, "guests_50", "cs_too_big");
    for (const plan of ["guests_50", "guests_100", "guests_500"]) {
      await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();
      const res = await usePrepaid(id, host, "guests_50");
      expect(res.status, plan).toBe(400);
      expect(await res.text()).toBe("This event already has room for that many guests.");
      expect((await eventRow(id)).plan).toBe(plan);
    }
    expect(await usedBy(email)).toEqual([]);
  });

  it("refuses a tier the host has no credit for, and a tier that isn't one", async () => {
    const { email, host, id } = await hostWithPack("tier-none");
    const none = await usePrepaid(id, host, "guests_50");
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
    await giveCredit(email, "guests_50", "cs_tier_both_gift");
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    expect(sheet).toContain("You’ve already paid for some of these sizes. Tap one that says “Use” to give it to this event, with nothing more to pay.");
    expect(sheet).toMatch(spendRow(id, "guests_50", "Use your last"));
    expect(sheet).toMatch(spendRow(id, "guests_500", "Use 1 of 5"));
    expect(sheet.search(spendRow(id, "guests_50", "Use your last"))).toBeLessThan(sheet.search(spendRow(id, "guests_500", "Use 1 of 5")));

    expect((await usePrepaid(id, host, "guests_50")).status).toBe(303);
    const used = (await creditsOf(email)).filter((credit) => credit.used_at !== null).map((credit) => credit.plan);
    expect(used).toEqual(["guests_50"]);
    const after = await pageText(`/host/events/${id}`, host);
    expect(after).toContain(useForm(id, "guests_500"));
    expect(after).toContain("Use 1 of your 5 prepaid events</button>");
    expect(after).not.toContain(useForm(id, "guests_50"));
    expect((await usePrepaid(id, host)).status).toBe(303);
    expect((await eventRow(id)).plan).toBe("guests_500");
  });
});

async function givePack(email: string, sessionId: string, plan: string, { events, used = 0, boughtAt = Date.now() }: { events: number; used?: number; boughtAt?: number }) {
  const add = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at, used_at) VALUES (?, ?, ?, ?, ?, ?)");
  await env.DB.batch(Array.from({ length: events }, (_, i) => add.bind(sessionId, i + 1, email, plan, boughtAt, i < used ? 1 : null)));
}

const planNotes = (page: string) => [...page.matchAll(/<p class="plan-note prepaid-left">([^<]*)<\/p>/g)].map(([, note]) => note);

describe("a host with prepaid events of several sizes", () => {
  it("reads how many are left of each size on the packs page, their events and the plan card", async () => {
    const email = "sizes-many@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await givePack(email, "cs_sizes_big", "guests_250", { events: 3 });
    await givePack(email, "cs_sizes_small_a", "guests_50", { events: 4, used: 1 });
    await givePack(email, "cs_sizes_small_b", "guests_50", { events: 3 });
    await givePack(email, "cs_sizes_gone", "guests_25", { events: 3, used: 3 });
    await givePack(email, "cs_sizes_big_new", "guests_500", { events: 3, used: 2 });
    await givePack(email, "cs_sizes_big_old", "guests_100", { events: 3, used: 3 });

    const packs = await pageText("/host/packs", host);
    const lines = [...packs.matchAll(/<li><b>(\d+)<\/b> of (\d+) prepaid events left <span>for ([^<]+)<\/span><\/li>/g)].map(([, left, total, guests]) => `${left}/${total} for ${guests}`);
    expect(lines).toEqual(["0/3 for up to 25 guests", "6/7 for up to 50 guests", "4/9 for over 50 guests"]);
    const line = "10 prepaid events left: 6 for up to 50 guests, 4 for over 50 guests";
    expect(await pageText("/host", host)).toContain(`<a class="prepaid" href="/host/packs">${line}</a>`);
    expect(planNotes(await pageText(`/host/events/${id}`, host))).toEqual([`You have ${line}.`]);
  });

  it("names the size when only one is held, and counts only sizes that would make the event bigger", async () => {
    const email = "sizes-one@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await givePack(email, "cs_sizes_one", "guests_500", { events: 3, used: 2 });
    expect(await pageText("/host", host)).toContain(">1 prepaid event left, for over 50 guests</a>");
    expect(planNotes(await pageText(`/host/events/${id}`, host))).toEqual(["You have 1 prepaid event left, for over 50 guests."]);
    await env.DB.prepare("UPDATE events SET plan = 'guests_500' WHERE id = ?").bind(id).run();
    expect(planNotes(await pageText(`/host/events/${id}`, host))).toEqual([]);
  });

  it("spends a held size from its own row on the upgrade sheet, and charges only for the others", async () => {
    const email = "sizes-rows@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await givePack(email, "cs_rows", "guests_50", { events: 3 });
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    const rows = [...sheet.matchAll(/<form method="post" action="\/host\/events\/\d+\/([a-z-]+)"><input type="hidden" name="tier" value="([^"]+)">(?:<input[^>]*>)?<button type="submit" class="tier"><span class="title">[^<]*<\/span><span class="price(?: use)?">([^<]*)</g)];
    expect(rows.map(([, action, plan, cost]) => `${plan} ${action} ${cost}`)).toEqual([
      "guests_25 upgrade $2.49",
      "guests_50 use-prepaid Use 1 of 3",
      "guests_500 upgrade $22.99",
    ]);
    expect((await usePrepaid(id, host, "guests_50")).status).toBe(303);
    expect((await eventRow(id)).plan).toBe("guests_50");
    expect(await pageText(`/host/events/${id}`, host), "the next size up costs the usual difference").toContain('<span class="title">Over 50 guests</span><span class="price">$15.50</span>');
  });

  it("marks a gifted size as a gift, and leaves it out of the count of prepaid events", async () => {
    const email = "sizes-gift@example.com";
    const host = await signIn(email);
    const id = await createEvent(email, host);
    await givePack(email, "cs_with_gift", "guests_500", { events: 3 });
    await giveCredit(email, "guests_50", "cs_sizes_gift");
    await env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES ('cs_sizes_gift', ?, 'Mum', '', 0)").bind(email).run();
    const sheet = await pageText(`/host/events/${id}/upgrade`, host);
    expect(sheet).toMatch(spendRow(id, "guests_50", "Use gift"));
    expect(sheet).toMatch(spendRow(id, "guests_500", "Use 1 of 3"));
    expect(planNotes(sheet)).toEqual(["You have 3 prepaid events left, for over 50 guests."]);
    expect((await usePrepaid(id, host, "guests_50")).headers.get("location")).toBe(`/host/events/${id}?checkout=gift`);
  });

  it("names each pack's own events in the offer to refund it", async () => {
    const email = "sizes-refund@example.com";
    const host = await signIn(email);
    await givePack(email, "cs_refund_ten", "guests_100", { events: 10 });
    expect(await pageText("/host/packs", host)).toMatch(/Refunding it takes away its 10 events for over 50 guests\.\s*<\/p><button type="submit" class="secondary">Refund your pack</);
    await givePack(email, "cs_refund_three", "guests_25", { events: 3 });
    const page = await pageText("/host/packs", host);
    const offers = [...page.matchAll(/name="pack" value="([^"]+)"><span>[^<]*<small>14 more days<\/small><\/span><button type="submit" class="secondary" aria-label="Refund ([^"]+)"/g)].map(([, session, contents]) => `${session}: ${contents}`);
    expect(page).toContain("so you can get a full refund for each one. Refunding a pack takes away the events in it.</p>");
    expect(offers.sort()).toEqual(["cs_refund_ten: 10 events for over 50 guests", "cs_refund_three: 3 events for up to 25 guests"]);
  });

  it("thanks a host back from Stripe with the number they just bought, not all they hold", async () => {
    const email = "sizes-thanks@example.com";
    const host = await signIn(email);
    await givePack(email, "cs_thanks_before", "guests_250", { events: 5 });
    expect(await pageText("/host/packs?bought=cs_thanks_new", host)).toContain('id="pack-confirming"');
    await givePack(email, "cs_thanks_new", "guests_25", { events: 20 });
    const page = await pageText("/host/packs?bought=cs_thanks_new", host);
    expect(page).toContain("Your 20 events are ready to use.");
    expect(page).not.toContain('id="pack-confirming"');
    const other = await signIn("sizes-thanks-other@example.com");
    expect(await pageText("/host/packs?bought=cs_thanks_new", other)).not.toContain("events are ready");
  });
});
