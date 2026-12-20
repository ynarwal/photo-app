import { Hono } from "hono";
import { HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { badRequest } from "../../core/html";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { upgradeEvent, type Payment } from "./queries";
import { PAID_TIERS, price, upgradeOffers } from "./tiers";
import type { Plan } from "../../core/event";

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/upgrade`, ownedEventGate(), (c) => startCheckout(c.req.raw, c.env, c.var.event));
routes.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));

type CheckoutSession = { url?: string; error?: { type?: string; code?: string } };

// Only Stripe's hosted page sees card details. The plan changes later, when Stripe's signed webhook confirms payment.
async function startCheckout(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const tier = upgradeOffers(event.plan).find((offer) => offer.plan === form?.get("tier"));
  if (!tier) return badRequest("Please pick a guest tier above this event’s plan.");
  const eventUrl = `${new URL(request.url).origin}/host/events/${event.id}`;
  const params = new URLSearchParams({
    mode: "payment",
    // New Stripe accounts have this on, which makes Stripe the seller and refuses an item with no tax code.
    "managed_payments[enabled]": "false",
    success_url: `${eventUrl}?checkout=done&tier=${tier.plan}`,
    cancel_url: eventUrl,
    client_reference_id: String(event.id),
    customer_email: event.host_email,
    "metadata[event_id]": String(event.id),
    "metadata[plan]": tier.plan,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(tier.due),
    "line_items[0][price_data][product_data][name]": `Photo event for up to ${tier.guests} guests`,
  });
  const checkoutUrl = await openCheckout(env, params);
  if (!checkoutUrl) return badRequest("We couldn’t open the payment page. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: checkoutUrl } });
}

// Logs Stripe's error type and code but not its message, which can repeat what we sent, such as the host's email.
async function openCheckout(env: Env, params: URLSearchParams): Promise<string | null> {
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
  return new Uint8Array(hex.match(/../g)!.map((pair) => parseInt(pair, 16)));
}

// Stripe signs `${timestamp}.${body}` with HMAC-SHA256 and sends "t=...,v1=...[,v1=...]" in Stripe-Signature.
async function isSignedByStripe(body: string, header: string | null, secret: string | undefined, now: number): Promise<boolean> {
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

type StripeEvent = {
  type?: unknown;
  data?: { object?: { id?: unknown; amount_total?: unknown; payment_status?: unknown; metadata?: { event_id?: unknown; plan?: unknown } } };
};

// A bank debit completes checkout unpaid, and the second event follows days later when the money arrives.
const PAYMENT_EVENTS: unknown[] = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];

function parsePayment(body: string): Payment | null {
  let parsed: StripeEvent;
  try {
    parsed = JSON.parse(body) as StripeEvent;
  } catch {
    return null;
  }
  const session = parsed.data?.object;
  const isPaidCheckout = PAYMENT_EVENTS.includes(parsed.type) && session?.payment_status === "paid";
  if (!isPaidCheckout) return null;
  const eventId = String(session.metadata?.event_id ?? "");
  const tier = PAID_TIERS.find((candidate) => candidate.plan === session.metadata?.plan);
  const sessionId = typeof session.id === "string" ? session.id : "";
  const amount = session.amount_total;
  const isAmount = typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0;
  if (!/^\d+$/.test(eventId) || !tier || !sessionId || !isAmount) return null;
  return { sessionId, eventId: Number(eventId), tier, amount };
}

// Says what went wrong with a payment the host made, so the owner can find it in the logs and refund it.
function paymentProblem({ sessionId, eventId, tier, amount }: Payment, planBefore: Plan | null): string | null {
  const paid = `${sessionId} for event ${eventId} paid ${price(amount)} for ${tier.plan}`;
  if (planBefore === null) return `payment ${paid}, but the event no longer exists`;
  const offer = upgradeOffers(planBefore).find((candidate) => candidate.plan === tier.plan);
  if (!offer) return `payment ${paid}, but the plan stayed ${planBefore}`;
  if (amount > offer.due) return `payment ${paid}, more than the ${price(offer.due)} due from ${planBefore}`;
  return null;
}

async function stripeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const isSigned = await isSignedByStripe(body, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET, Date.now());
  if (!isSigned) return new Response("Bad signature", { status: 400, headers: { "content-type": "text/plain" } });
  const payment = parsePayment(body);
  if (!payment) return new Response(null, { status: 204 });
  const { planBefore, isNew } = await upgradeEvent(env, payment);
  const problem = isNew || planBefore === null ? paymentProblem(payment, planBefore) : null;
  if (problem) console.warn(problem);
  return new Response(null, { status: 204 });
}
