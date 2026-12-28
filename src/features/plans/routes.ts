import { Hono } from "hono";
import { HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { badRequest, requestCountry } from "../../core/html";
import { ownedEventGate, sessionEmail, sessionHash, type OwnedEvent } from "../../core/host-session";
import {
  addGift,
  addPackCredits,
  releaseGiftEmail,
  findCreditSession,
  findPackCredits,
  recordReturn,
  refundCredits,
  refundEventPayment,
  spendPackCredit,
  upgradeEvent,
  type RecordedPayment,
} from "./queries";
import { checkoutCurrency, readForm, refundFailed, toCheckout, unknownCurrency } from "./checkout-form";
import { emailGiftRecipient } from "./gift";
import { findCreditCheckout, isSignedByStripe, openCheckout, parseFullRefund, parsePurchase, refundCheckout, packMetadata, type GiftPurchase, type PackPurchase, type Payment } from "./stripe";
import { claimPackRefund, findRefundablePacks, releasePackRefund } from "./pack-refunds/queries";
import { packCost, parsePack, START_PACK } from "./packs";
import { currencyFor, currentTier, guestRange, PACK_REFUND_DAYS, price, upgradeOffers } from "./tiers";
import { packsPage } from "./packs-page";
import type { Plan } from "../../core/event";

const PACKS_PATH = "/host/packs";
const BACK_TO_PACKS = { path: PACKS_PATH, label: "Back to event packs" };

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/upgrade`, ownedEventGate(), (c) => startCheckout(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/use-prepaid`, ownedEventGate(), (c) => usePrepaidEvent(c.req.raw, c.env, c.var.event));
routes.get(PACKS_PATH, (c) => showPacks(c.req.raw, c.env));
routes.post(PACKS_PATH, (c) => buyPack(c.req.raw, c.env));
routes.post(`${PACKS_PATH}/refund`, (c) => refundPack(c.req.raw, c.env));
routes.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));

async function formField(request: Request, name: string): Promise<unknown> {
  return (await readForm(request))?.get(name);
}

// The plan changes later, when Stripe's signed webhook confirms payment.
async function startCheckout(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await readForm(request);
  const tier = upgradeOffers(event.plan).find((offer) => offer.plan === form?.get("tier"));
  if (!tier) return badRequest("Please pick a guest tier above this event’s plan.");
  const currency = checkoutCurrency(form, request);
  if (!currency) return unknownCurrency();
  const eventUrl = `${new URL(request.url).origin}/host/events/${event.id}`;
  const checkoutUrl = await openCheckout(env, {
    email: event.signed_in_email,
    cents: tier.due[currency],
    currency,
    name: `Photo event for ${guestRange(tier.guests)}`,
    successUrl: `${eventUrl}?checkout=done&tier=${tier.plan}`,
    cancelUrl: eventUrl,
    metadata: { event_id: String(event.id), plan: tier.plan },
    reference: String(event.id),
  });
  return toCheckout(checkoutUrl, { path: `/host/events/${event.id}/upgrade`, label: "Back to the prices" });
}

async function usePrepaidEvent(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const tier = currentTier(await formField(request, "tier"));
  if (!tier) return badRequest("Please pick which prepaid event to use.");
  const isBigEnough = !upgradeOffers(event.plan).some((offer) => offer.plan === tier.plan);
  if (isBigEnough) return badRequest("This event already has room for that many guests.");
  const outcome = await spendPackCredit(env, event.id, event.signed_in_email, tier);
  if (outcome === "none-left") return badRequest("You have no prepaid events left.");
  const checkout = outcome === "used-gift" ? "gift" : "prepaid";
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}?checkout=${checkout}` } });
}

async function showPacks(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const picked = parsePack(url.searchParams.get("events"), url.searchParams.get("tier"));
  const next = picked ? `${PACKS_PATH}?events=${picked.events}&tier=${picked.tier.plan}` : PACKS_PATH;
  const toLogin = () => Response.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, url).href, 302);
  const boughtSession = url.searchParams.get("bought");
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return toLogin();
  const [email, { sizes: credits, arrived }, refundable] = await Promise.all([
    sessionEmail(request, env),
    findPackCredits(env, tokenHash, boughtSession),
    findRefundablePacks(env, tokenHash, Date.now()),
  ]);
  if (!email) return toLogin();
  const isRefunded = url.searchParams.get("refunded") !== null;
  const returning = boughtSession === null ? null : { arrived };
  return packsPage({ email, currency: currencyFor(requestCountry(request)), start: picked ?? START_PACK, credits, refundable, returning, isRefunded });
}

// The credits come out before Stripe is asked, so none can be spent meanwhile, and go back if Stripe refuses.
async function refundPack(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const sessionId = await formField(request, "pack");
  const claim = typeof sessionId === "string" && sessionId ? await claimPackRefund(env, email, sessionId, Date.now()) : null;
  if (!claim) return badRequest(`This pack can’t be refunded. A pack is refunded only within ${PACK_REFUND_DAYS} days and before any of its events are used.`);
  const paymentIntent = await refundCheckout(env, claim.sessionId, claim.paymentIntent);
  if (!paymentIntent) {
    await releasePackRefund(env, claim);
    return refundFailed(BACK_TO_PACKS);
  }
  await refundCredits(env, claim.sessionId, paymentIntent);
  return new Response(null, { status: 303, headers: { location: `${PACKS_PATH}?refunded` } });
}

async function buyPack(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await readForm(request);
  const pack = parsePack(form?.get("events"), form?.get("tier"));
  if (!pack) return badRequest("Please reload the page, then pick how many events you want and how many guests each one is for.");
  const currency = checkoutCurrency(form, request);
  if (!currency) return unknownCurrency();
  const packsUrl = `${new URL(request.url).origin}${PACKS_PATH}`;
  const checkoutUrl = await openCheckout(env, {
    email,
    cents: packCost(pack, currency).total,
    currency,
    name: `Pack of ${pack.events} photo events for ${guestRange(pack.tier.guests)} each`,
    // Stripe fills in the session id, which is how the page knows whether this pack has arrived.
    successUrl: `${packsUrl}?bought={CHECKOUT_SESSION_ID}`,
    cancelUrl: packsUrl,
    metadata: packMetadata(pack, email),
  });
  return toCheckout(checkoutUrl, BACK_TO_PACKS);
}

// The difference due from the plan before, at the prices the payment's Checkout was started with. Null when it is no upgrade.
function upgradeDue({ tier, currency }: Payment, planBefore: Plan): number | null {
  const isUpgrade = upgradeOffers(planBefore).some((offer) => offer.plan === tier.plan);
  if (!isUpgrade) return null;
  return tier.prices[currency] - (currentTier(planBefore)?.prices[currency] ?? 0);
}

// Says what went wrong with a payment the host made, so the owner can find it in the logs and refund it.
function paymentProblem(payment: Payment, planBefore: Plan | null): string | null {
  const { sessionId, eventId, tier, amount, currency } = payment;
  const paid = `${sessionId} for event ${eventId} paid ${price(amount, currency)} for ${tier.plan}`;
  if (planBefore === null) return `payment ${paid}, but the event no longer exists`;
  const due = upgradeDue(payment, planBefore);
  if (due === null) return `payment ${paid}, but the plan stayed ${planBefore}`;
  if (amount > due) return `payment ${paid}, more than the ${price(due, currency)} due from ${planBefore}`;
  return null;
}

async function stripeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const isSigned = await isSignedByStripe(body, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET, Date.now());
  if (!isSigned) return new Response("Bad signature", { status: 400, headers: { "content-type": "text/plain" } });
  const refund = parseFullRefund(body);
  if (refund) return applyRefund(env, refund.paymentIntent);
  const purchase = parsePurchase(body);
  if (purchase?.kind === "gift") return applyGift(env, purchase);
  if (purchase?.kind === "unread-pack") return refuseUnreadPack(purchase.sessionId);
  if (purchase?.kind === "pack") await applyPack(env, purchase);
  if (purchase?.kind === "event") return applyPayment(env, purchase);
  return new Response(null, { status: 204 });
}

// A refunded pack or gift loses its unused credits, and a refunded event payment moves its event back to the plan it had before.
// A refund Stripe couldn't tell us about answers 500, so Stripe retries it.
async function applyRefund(env: Env, paymentIntent: string): Promise<Response> {
  const creditSession = await findCreditSession(env, paymentIntent);
  const eventPayment = creditSession ? null : await refundEventPayment(env, paymentIntent);
  if (eventPayment?.outcome === "moved-back") console.log(`refund of ${eventPayment.sessionId} moved event ${eventPayment.eventId} back from ${eventPayment.from} to ${eventPayment.to}`);
  if (eventPayment?.outcome === "plan-kept") {
    console.warn(`refund of ${eventPayment.sessionId} left event ${eventPayment.eventId} on ${eventPayment.eventPlan}, because it has moved on from the ${eventPayment.bought} this payment bought`);
  }
  if (eventPayment) return new Response(null, { status: 204 });
  const sessionId = creditSession ?? (await findCreditCheckout(env, paymentIntent));
  if (sessionId === "failed") return new Response("Refund lookup failed", { status: 500, headers: { "content-type": "text/plain" } });
  if (sessionId) {
    const removed = await refundCredits(env, sessionId, paymentIntent);
    console.log(`refund of ${sessionId} removed ${removed} unused credits`);
  }
  return new Response(null, { status: 204 });
}

// Answers 500 so Stripe sends it again for three days, by when a version that can read it may be live.
function refuseUnreadPack(sessionId: string): Response {
  console.error(`pack ${sessionId} was paid, but its size, count, amount or currency isn't one we sell, so no events were added`);
  return new Response("Unknown pack", { status: 500, headers: { "content-type": "text/plain" } });
}

async function applyPack(env: Env, purchase: PackPurchase): Promise<void> {
  const { sessionId, pack, due, amount, currency } = purchase;
  const paid = `pack ${sessionId} of ${pack.events} for ${pack.tier.plan} paid ${price(amount, currency)}`;
  if (amount < due) {
    console.warn(`${paid}, less than its ${price(due, currency)}, so no events were added`);
    return;
  }
  if (amount > due) console.warn(`${paid}, more than its ${price(due, currency)}`);
  await addPackCredits(env, purchase);
}

// The whole payment when it bought nothing, or what it cost over the difference that was due.
function centsOwedBack(payment: Payment, { planBefore, isApplied }: RecordedPayment): number {
  const { amount } = payment;
  const boughtNothing = planBefore === null || isApplied === false;
  if (boughtNothing) return amount;
  if (isApplied === null) return 0;
  const due = upgradeDue(payment, planBefore);
  return due === null ? 0 : Math.max(0, amount - due);
}

// Gives back money the host shouldn't have paid: a second payment for a plan the event already has, one for an event that is gone,
// or the full price where only the difference was due. A refund Stripe refused answers 500, so Stripe sends the webhook again.
async function applyPayment(env: Env, payment: Payment): Promise<Response> {
  const done = new Response(null, { status: 204 });
  const recorded = await upgradeEvent(env, payment);
  const problem = recorded.isNew || recorded.planBefore === null ? paymentProblem(payment, recorded.planBefore) : null;
  if (problem) console.warn(problem);
  const cents = centsOwedBack(payment, recorded);
  if (cents === 0 || recorded.isReturned) return done;
  const owed = `payment ${payment.sessionId} for event ${payment.eventId} is owed ${price(cents, payment.currency)} back`;
  if (!payment.paymentIntent) {
    console.error(`${owed}, but Stripe named no payment to refund, so refund it by hand`);
    return done;
  }
  const refunded = await refundCheckout(env, payment.sessionId, payment.paymentIntent, cents);
  if (!refunded) {
    console.error(`${owed}, and the refund failed, so Stripe will retry the webhook`);
    return new Response("Refund not made", { status: 500, headers: { "content-type": "text/plain" } });
  }
  await recordReturn(env, payment.sessionId, cents);
  console.log(`${owed}, and it was refunded`);
  return done;
}

// The credit is added once and kept. A failed email answers 500, so Stripe delivers the webhook again and the retry sends it.
async function applyGift(env: Env, gift: GiftPurchase): Promise<Response> {
  const done = new Response(null, { status: 204 });
  const tierPrice = gift.tier.prices[gift.currency];
  if (gift.amount < tierPrice) {
    console.warn(`gift ${gift.sessionId} paid ${price(gift.amount, gift.currency)} for ${gift.tier.plan}, less than its ${price(tierPrice, gift.currency)}, so no credit was added`);
    return done;
  }
  const claim = await addGift(env, gift);
  if (!claim) return done;
  const isSent = await emailGiftRecipient(env, gift);
  if (isSent) return done;
  await releaseGiftEmail(env, claim);
  console.error(`gift ${gift.sessionId} email not sent, so Stripe will retry the webhook`);
  return new Response("Gift email not sent", { status: 500, headers: { "content-type": "text/plain" } });
}
