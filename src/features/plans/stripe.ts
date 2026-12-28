import { EMAIL_PATTERN } from "../../core/email";
import { parseGift, type GiftOrder } from "./gift";
import { oldPackDue, oldSizePackDue, packCost, parsePack, type Pack, type PackDue } from "./packs";
import { boughtTier, parseCurrency, type Currency, type Tier } from "./tiers";

// email is null when the payer isn't the host, as with a gift, so they type their own on Stripe.
type Order = { email: string | null; cents: number; currency: Currency; name: string; successUrl: string; cancelUrl: string; metadata: Record<string, string>; reference?: string };
type CheckoutSession = { url?: string; error?: { type?: string; code?: string } };

// A minute over Stripe's shortest, so a slow request never asks for less than it allows. A stale tab's page is gone before the host can pay twice.
const CHECKOUT_OPEN_S = 31 * 60;

// Opens Stripe's hosted payment page, the only place that sees card details, and returns its address.
// Logs Stripe's error type and code but not its message, which can repeat what we sent, such as the host's email.
export async function openCheckout(env: Env, order: Order): Promise<string | null> {
  const params = new URLSearchParams({
    mode: "payment",
    // New Stripe accounts have this on, which makes Stripe the seller and refuses an item with no tax code.
    "managed_payments[enabled]": "false",
    expires_at: String(Math.floor(Date.now() / 1000) + CHECKOUT_OPEN_S),
    success_url: order.successUrl,
    cancel_url: order.cancelUrl,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": order.currency,
    "line_items[0][price_data][unit_amount]": String(order.cents),
    "line_items[0][price_data][product_data][name]": order.name,
  });
  if (order.email) params.set("customer_email", order.email);
  if (order.reference) params.set("client_reference_id", order.reference);
  for (const [key, value] of Object.entries(order.metadata)) params.set(`metadata[${key}]`, value);
  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body: params,
    });
    const session = await res.json<CheckoutSession>().catch((): CheckoutSession => ({}));
    if (res.ok && session.url) return session.url;
    console.error(`checkout failed: status ${res.status}, type ${session.error?.type ?? "none"}, code ${session.error?.code ?? "none"}`);
  } catch (error) {
    console.error(`checkout failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return null;
}

const SIGNATURE_TOLERANCE_S = 300;

function hexBytes(hex: string): Uint8Array | null {
  if (!/^([0-9a-f]{2})+$/.test(hex)) return null;
  return new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));
}

// Stripe signs `${timestamp}.${body}` with HMAC-SHA256 and sends "t=...,v1=...[,v1=...]" in Stripe-Signature.
export async function isSignedByStripe(body: string, header: string | null, secret: string | undefined, now: number): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((part) => part.split("="));
  const timestamp = parts.find(([key]) => key === "t")?.[1] ?? "";
  const isFresh = /^\d+$/.test(timestamp) && Math.abs(now / 1000 - Number(timestamp)) <= SIGNATURE_TOLERANCE_S;
  if (!isFresh) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = new TextEncoder().encode(`${timestamp}.${body}`);
  for (const [name, value] of parts) {
    const signature = name === "v1" && value ? hexBytes(value) : null;
    if (signature && (await crypto.subtle.verify("HMAC", key, signature, signed))) return true;
  }
  return false;
}

const OLD_PACK_KIND = "pack";
// Its own name, because a version that knows only "pack" would add 5 events for 250 guests whatever was bought.
const SIZED_PACK_KIND = "sized_pack";
const PACK_KINDS: unknown[] = [OLD_PACK_KIND, SIZED_PACK_KIND];

export function packMetadata({ events, tier }: Pack, hostEmail: string): Record<string, string> {
  return { kind: SIZED_PACK_KIND, host_email: hostEmail, events: String(events), plan: tier.plan };
}

// paymentIntent is the Stripe payment a later refund names, or null when Stripe sent none.
export type Payment = { sessionId: string; paymentIntent: string | null; eventId: number; tier: Tier; amount: number; currency: Currency };
export type PackPurchase = { kind: "pack"; sessionId: string; paymentIntent: string | null; hostEmail: string; amount: number; currency: Currency } & PackDue;
// A paid pack whose size, count, amount or currency this version can't read.
export type UnreadPack = { kind: "unread-pack"; sessionId: string };
export type GiftPurchase = { kind: "gift"; sessionId: string; paymentIntent: string | null; amount: number; currency: Currency } & GiftOrder;
export type Purchase = ({ kind: "event" } & Payment) | PackPurchase | UnreadPack | GiftPurchase;

type Metadata = { kind?: unknown; host_email?: unknown; events?: unknown; event_id?: unknown; plan?: unknown; recipient_email?: unknown; from_name?: unknown; note?: unknown };
type StripeObject = { id?: unknown; amount_total?: unknown; currency?: unknown; payment_status?: unknown; payment_intent?: unknown; refunded?: unknown; status?: unknown; metadata?: Metadata };
type StripeEvent = { type?: unknown; data?: { object?: StripeObject } };

function parseEvent(body: string): StripeEvent | null {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function paymentIntentOf(object: StripeObject): string | null {
  return typeof object.payment_intent === "string" && object.payment_intent ? object.payment_intent : null;
}

// Stripe sends charge.refunded for each refund, and sets refunded once the whole charge has been given back.
// A dispute the host's bank decides for them takes the whole payment back too, so it counts as a full refund.
export function parseFullRefund(body: string): { paymentIntent: string } | null {
  const parsed = parseEvent(body);
  const object = parsed?.data?.object;
  const isFullRefund = parsed?.type === "charge.refunded" && object?.refunded === true;
  const isLostDispute = parsed?.type === "charge.dispute.closed" && object?.status === "lost";
  const paymentIntent = object && (isFullRefund || isLostDispute) ? paymentIntentOf(object) : null;
  return paymentIntent ? { paymentIntent } : null;
}

type SessionList = { data?: { id?: unknown; metadata?: Metadata }[] };

// Asks Stripe which pack or gift Checkout session took this payment, for purchases made before we kept the payment.
// Returns null when the payment wasn't for a pack or gift, and "failed" when Stripe couldn't answer, so the webhook is retried.
export async function findCreditCheckout(env: Env, paymentIntent: string): Promise<string | null | "failed"> {
  const url = `https://api.stripe.com/v1/checkout/sessions?${new URLSearchParams({ payment_intent: paymentIntent, limit: "1" })}`;
  try {
    const res = await fetch(url, { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } });
    if (!res.ok) {
      console.error(`refund lookup failed: status ${res.status}`);
      return "failed";
    }
    const session = (await res.json<SessionList>()).data?.[0];
    const isCredit = PACK_KINDS.includes(session?.metadata?.kind) || session?.metadata?.kind === "gift";
    return isCredit && typeof session?.id === "string" ? session.id : null;
  } catch (error) {
    console.error(`refund lookup failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return "failed";
  }
}

async function checkoutPaymentIntent(env: Env, sessionId: string): Promise<string | null> {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } });
  if (!res.ok) {
    console.error(`refund failed: checkout lookup status ${res.status}`);
    return null;
  }
  return paymentIntentOf(await res.json<StripeObject>());
}

// Refunds a Checkout session's payment, in the currency it was paid in, and returns the payment refunded or null when Stripe didn't.
// Without cents the whole payment goes back. A payment Stripe says was already refunded in full counts as refunded.
// paymentIntent is null for a purchase made before we kept it, so Stripe is asked for it.
export async function refundCheckout(env: Env, sessionId: string, paymentIntent: string | null, cents?: number): Promise<string | null> {
  try {
    const intent = paymentIntent ?? (await checkoutPaymentIntent(env, sessionId));
    if (!intent) return null;
    const res = await fetch("https://api.stripe.com/v1/refunds", {
      method: "POST",
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ payment_intent: intent, reason: "requested_by_customer", ...(cents === undefined ? {} : { amount: String(cents) }) }),
    });
    if (res.ok) return intent;
    const body = await res.json<CheckoutSession>().catch((): CheckoutSession => ({}));
    if (body.error?.code === "charge_already_refunded") return intent;
    console.error(`refund failed: status ${res.status}, type ${body.error?.type ?? "none"}, code ${body.error?.code ?? "none"}`);
  } catch (error) {
    console.error(`refund failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return null;
}

// A bank debit completes checkout unpaid, and the second event follows days later when the money arrives.
const PAYMENT_EVENTS: unknown[] = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];

export function parsePurchase(body: string): Purchase | null {
  const parsed = parseEvent(body);
  const session = parsed?.data?.object;
  const isPaidCheckout = PAYMENT_EVENTS.includes(parsed?.type) && session?.payment_status === "paid";
  if (!isPaidCheckout || typeof session.id !== "string" || !session.id) return null;
  const metadata = session.metadata ?? {};
  // Stripe always sends the currency. Without one, the amount is read as US dollars, the only currency before local prices.
  const currency = session.currency === undefined ? "usd" : parseCurrency(session.currency);
  if (PACK_KINDS.includes(metadata.kind)) return parsePackPurchase(session.id, paymentIntentOf(session), { amount: session.amount_total, currency }, metadata);
  if (!currency) return null;
  const paid = { amount: session.amount_total, currency };
  if (metadata.kind === "gift") return parseGiftPurchase(session.id, paymentIntentOf(session), paid, metadata);
  return parseEventUpgrade(session.id, paymentIntentOf(session), paid, metadata);
}

function packDue(metadata: Metadata, currency: Currency): PackDue | null {
  const isOldPack = metadata.kind === OLD_PACK_KIND && metadata.events === undefined && metadata.plan === undefined;
  if (isOldPack) return oldPackDue(currency);
  const pack = parsePack(metadata.events, metadata.plan);
  if (pack) return { pack, due: packCost(pack, currency).total };
  return oldSizePackDue(metadata.events, metadata.plan, currency);
}

function parsePackPurchase(sessionId: string, paymentIntent: string | null, paid: { amount: unknown; currency: Currency | null }, metadata: Metadata): PackPurchase | UnreadPack | null {
  const hostEmail = metadata.host_email;
  const isEmail = typeof hostEmail === "string" && EMAIL_PATTERN.test(hostEmail);
  if (!isEmail) return null;
  const { amount, currency } = paid;
  const bought = currency && packDue(metadata, currency);
  if (!bought || !isWholeAmount(amount)) return { kind: "unread-pack", sessionId };
  return { kind: "pack", sessionId, paymentIntent, hostEmail, amount, currency, ...bought };
}

function isWholeAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

// Stripe drops a metadata value that was sent empty, so a gift with no note arrives without the key.
type Paid = { amount: unknown; currency: Currency };

function parseGiftPurchase(sessionId: string, paymentIntent: string | null, { amount, currency }: Paid, metadata: Metadata): GiftPurchase | null {
  const tier = boughtTier(metadata.plan);
  const gift = parseGift({ tier: tier?.plan ?? "", email: text(metadata.recipient_email), fromName: text(metadata.from_name), note: text(metadata.note) });
  if (!tier || gift.kind !== "order" || !isWholeAmount(amount)) return null;
  return { kind: "gift", sessionId, paymentIntent, amount, currency, ...gift.order, tier };
}

function parseEventUpgrade(sessionId: string, paymentIntent: string | null, { amount, currency }: Paid, metadata: Metadata): Purchase | null {
  const eventId = String(metadata.event_id ?? "");
  const tier = boughtTier(metadata.plan);
  if (!/^\d+$/.test(eventId) || !tier || !isWholeAmount(amount)) return null;
  return { kind: "event", sessionId, paymentIntent, eventId: Number(eventId), tier, amount, currency };
}
