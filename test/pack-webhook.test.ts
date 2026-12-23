import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PACK_COUNTS, packCost } from "../src/features/plans/packs";
import { packMetadata } from "../src/features/plans/stripe";
import { CURRENCIES, PAID_TIERS } from "../src/features/plans/tiers";

type Session = { amount?: unknown; currency?: unknown; metadata: Record<string, unknown> };

function checkout(sessionId: string, { amount, currency = "usd", metadata }: Session) {
  const session = { id: sessionId, amount_total: amount, currency, payment_status: "paid", payment_intent: `pi_${sessionId}`, metadata };
  return { type: "checkout.session.completed", data: { object: session } };
}

async function send(event: object, secret = "whsec_test_stub") {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return (await exports.default.fetch("https://example.com/stripe/webhook", { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body })).status;
}

async function creditsOf(sessionId: string) {
  return (await env.DB.prepare("SELECT buyer_email, plan, COUNT(*) AS events FROM pack_credits WHERE stripe_session_id = ? GROUP BY buyer_email, plan").bind(sessionId).all()).results;
}

const HOST = "sized@example.com";
const tenForHundred = { kind: "sized_pack", host_email: HOST, events: "10", plan: "guests_100" };
const oldPack = { kind: "pack", host_email: HOST };
const quiet = (level: "warn" | "error") => vi.spyOn(console, level).mockImplementation(() => {});

afterEach(() => vi.restoreAllMocks());

describe("the webhook for a pack of any size and count", () => {
  it("adds as many events as were paid for, at the size paid for", async () => {
    const warn = quiet("warn");
    for (const [i, events] of PACK_COUNTS.entries()) {
      const tier = PAID_TIERS[i % PAID_TIERS.length]!;
      const currency = CURRENCIES[i % CURRENCIES.length]!;
      const pack = { events, tier };
      expect(await send(checkout(`cs_any_${events}`, { amount: packCost(pack, currency).total, currency, metadata: packMetadata(pack, HOST) }))).toBe(204);
      expect(await creditsOf(`cs_any_${events}`)).toEqual([{ buyer_email: HOST, plan: tier.plan, events }]);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("adds 50 events once, however often Stripe sends them", async () => {
    const fifty = checkout("cs_fifty", { amount: packCost({ events: 50, tier: PAID_TIERS[0]! }, "usd").total, metadata: { ...tenForHundred, events: "50", plan: "guests_25" } });
    expect(await Promise.all([send(fifty), send(fifty)])).toEqual([204, 204]);
    expect(await send(fifty)).toBe(204);
    expect(await creditsOf("cs_fifty")).toEqual([{ buyer_email: HOST, plan: "guests_25", events: 50 }]);
  });

  it("adds nothing without Stripe's signature", async () => {
    expect(await send(checkout("cs_sized_forged", { amount: 13110, metadata: tenForHundred }), "whsec_wrong")).toBe(400);
    expect(await creditsOf("cs_sized_forged")).toEqual([]);
  });

  it.each([
    ["a cent too little", { amount: 13109 }],
    ["the price of 5", { amount: 6995 }],
    ["the right number in a weaker currency", { amount: 13110, currency: "aud" }],
    ["nothing", { amount: 0 }],
  ])("adds nothing when %s was paid, and logs it", async (name, paid) => {
    const warn = quiet("warn");
    const sessionId = `cs_short_${name}`;
    expect(await send(checkout(sessionId, { ...paid, metadata: tenForHundred }))).toBe(204);
    expect(await creditsOf(sessionId)).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`${sessionId} of 10 for guests_100 paid`));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("so no events were added"));
  });

  it("adds the events when more was paid than they cost, and logs it", async () => {
    const warn = quiet("warn");
    expect(await send(checkout("cs_over", { amount: 13111, metadata: tenForHundred }))).toBe(204);
    expect(await creditsOf("cs_over")).toEqual([{ buyer_email: HOST, plan: "guests_100", events: 10 }]);
    expect(warn).toHaveBeenCalledWith("pack cs_over of 10 for guests_100 paid $131.11, more than its $131.10");
  });

  it.each<[string, Partial<Session>]>([
    ["a count that isn't sold", { metadata: { ...tenForHundred, events: "11" } }],
    ["a count written another way", { metadata: { ...tenForHundred, events: "10.0" } }],
    ["a size that isn't sold", { metadata: { ...tenForHundred, plan: "guests_1000" } }],
    ["the free size", { metadata: { ...tenForHundred, plan: "free" } }],
    ["no count", { metadata: { ...tenForHundred, events: undefined } }],
    ["no size", { metadata: { ...tenForHundred, plan: undefined } }],
    ["neither", { metadata: { ...oldPack, kind: "sized_pack" } }],
    ["a count alone on an older purchase", { metadata: { ...oldPack, events: "10" } }],
    ["a size alone on an older purchase", { metadata: { ...oldPack, plan: "guests_100" } }],
    ["an unknown currency", { currency: "chf" }],
    ["an unknown currency on an older purchase", { currency: "chf", metadata: oldPack }],
    ["no amount", { amount: undefined }],
    ["part of a cent", { amount: 99999.5 }],
  ])("refuses a paid pack with %s, so Stripe sends it again, and logs it", async (name, change) => {
    const error = quiet("error");
    const sessionId = `cs_unread_${name}`;
    expect(await send(checkout(sessionId, { amount: 999999, metadata: tenForHundred, ...change }))).toBe(500);
    expect(await creditsOf(sessionId)).toEqual([]);
    expect(error).toHaveBeenCalledWith(expect.stringContaining(sessionId));
  });
});

describe("a pack bought before sizes and counts were sold", () => {
  it.each([
    ["usd", 17900],
    ["gbp", 13900],
    ["eur", 15500],
    ["aud", 27500],
  ])("is 5 events for 250 guests at its own price in %s", async (currency, amount) => {
    const warn = quiet("warn");
    expect(await send(checkout(`cs_old_${currency}`, { amount, currency, metadata: oldPack }))).toBe(204);
    expect(await creditsOf(`cs_old_${currency}`)).toEqual([{ buyer_email: HOST, plan: "guests_250", events: 5 }]);
    expect(warn).not.toHaveBeenCalled();
    expect(await send(checkout(`cs_old_short_${currency}`, { amount: amount - 1, currency, metadata: oldPack }))).toBe(204);
    expect(await creditsOf(`cs_old_short_${currency}`)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("refunding a pack whose purchase never reached us", () => {
  it.each(["sized_pack", "pack"])("remembers the refund of a %s, so a late purchase adds nothing", async (kind) => {
    const sessionId = `cs_missed_${kind}`;
    const metadata = kind === "pack" ? oldPack : tenForHundred;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: [{ id: sessionId, metadata }] }));
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await send({ type: "charge.refunded", data: { object: { payment_intent: `pi_${sessionId}`, refunded: true } } })).toBe(204);
    expect(await send(checkout(sessionId, { amount: 17900, metadata }))).toBe(204);
    expect(await creditsOf(sessionId)).toEqual([]);
  });
});
