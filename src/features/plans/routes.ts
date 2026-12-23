import { Hono } from "hono";
import { HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { badRequest, requestCountry } from "../../core/html";
import { ownedEventGate, sessionEmail, type OwnedEvent } from "../../core/host-session";
import {
  addGift,
  addPackCredits,
  releaseGiftEmail,
  findCreditSession,
  findPackCredits,
  refundCredits,
  spendPackCredit,
  upgradeEvent,
} from "./queries";
import { emailGiftRecipient, giftFormValues, parseGift } from "./gift";
import { findCreditCheckout, isSignedByStripe, openCheckout, parseFullRefund, parsePurchase, refundCheckout, packMetadata, type GiftPurchase, type PackPurchase, type Payment } from "./stripe";
import { claimPackRefund, findRefundablePacks, releasePackRefund } from "./pack-refunds/queries";
import { packCost, parsePack, START_PACK } from "./packs";
import { currencyFor, PACK_REFUND_DAYS, paidTier, parseCurrency, price, upgradeOffers, type Currency } from "./tiers";
import { EMPTY_GIFT, giftPage } from "./gift-page";
import { packsPage } from "./packs-page";
import type { Plan } from "../../core/event";

const PACKS_PATH = "/host/packs";
const GIFT_PATH = "/gift";

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/upgrade`, ownedEventGate(), (c) => startCheckout(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/use-prepaid`, ownedEventGate(), (c) => usePrepaidEvent(c.req.raw, c.env, c.var.event));
routes.get(PACKS_PATH, (c) => showPacks(c.req.raw, c.env));
routes.post(PACKS_PATH, (c) => buyPack(c.req.raw, c.env));
routes.post(`${PACKS_PATH}/refund`, (c) => refundPack(c.req.raw, c.env));
routes.get(GIFT_PATH, (c) => giftPage(c.req.query("sent") === undefined ? EMPTY_GIFT : { kind: "sent" }, currencyFor(requestCountry(c.req.raw))));
routes.post(GIFT_PATH, (c) => startGiftCheckout(c.req.raw, c.env));
routes.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));

function readForm(request: Request): Promise<FormData | null> {
  return request.formData().catch(() => null);
}

async function formField(request: Request, name: string): Promise<unknown> {
  return (await readForm(request))?.get(name);
}

// A page from before local prices posts no currency, so it gets the one for the visitor's country.
function checkoutCurrency(form: FormData | null, request: Request): Currency | null {
  const posted = form?.get("currency") ?? null;
  if (posted === null) return currencyFor(requestCountry(request));
  return parseCurrency(posted);
}

function unknownCurrency(): Response {
  return badRequest("We can’t take payment in that currency. Please reload the page and try again.");
}

function toCheckout(checkoutUrl: string | null): Response {
  if (!checkoutUrl) return badRequest("We couldn’t open the payment page. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: checkoutUrl } });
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
    name: `Photo event for up to ${tier.guests} guests`,
    successUrl: `${eventUrl}?checkout=done&tier=${tier.plan}`,
    cancelUrl: eventUrl,
    metadata: { event_id: String(event.id), plan: tier.plan },
    reference: String(event.id),
  });
  return toCheckout(checkoutUrl);
}

async function usePrepaidEvent(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const tier = paidTier(await formField(request, "tier"));
  if (!tier) return badRequest("Please pick which prepaid event to use.");
  const isBigEnough = !upgradeOffers(event.plan).some((offer) => offer.plan === tier.plan);
  if (isBigEnough) return badRequest(`This event already has room for ${tier.guests} guests or more.`);
  const outcome = await spendPackCredit(env, event.id, event.signed_in_email, tier);
  if (outcome === "none-left") return badRequest("You have no prepaid events left.");
  const checkout = outcome === "used-gift" ? "gift" : "prepaid";
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}?checkout=${checkout}` } });
}

async function showPacks(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  const url = new URL(request.url);
  const picked = parsePack(url.searchParams.get("events"), url.searchParams.get("tier"));
  if (!email) {
    const next = picked ? `${PACKS_PATH}?events=${picked.events}&tier=${picked.tier.plan}` : PACKS_PATH;
    return Response.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, url).href, 302);
  }
  const boughtSession = url.searchParams.get("bought");
  const [{ sizes: credits, arrived }, refundable] = await Promise.all([findPackCredits(env, email, boughtSession), findRefundablePacks(env, email, Date.now())]);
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
    return badRequest("We couldn’t refund your pack just now. Your events are still here. Please try again.", 502);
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
    name: `Pack of ${pack.events} photo events for up to ${pack.tier.guests} guests each`,
    // Stripe fills in the session id, which is how the page knows whether this pack has arrived.
    successUrl: `${packsUrl}?bought={CHECKOUT_SESSION_ID}`,
    cancelUrl: packsUrl,
    metadata: packMetadata(pack, email),
  });
  return toCheckout(checkoutUrl);
}

// Anyone can give an event, so there's no session: the gifter types their own email on Stripe.
async function startGiftCheckout(request: Request, env: Env): Promise<Response> {
  const form = await readForm(request);
  const currency = checkoutCurrency(form, request);
  if (!currency) return unknownCurrency();
  const gift = parseGift(giftFormValues(form));
  if (gift.kind === "refused") return giftPage({ kind: "form", values: gift.values, refusal: gift }, currency, 400);
  const { tier, recipientEmail, fromName, note } = gift.order;
  const giftUrl = `${new URL(request.url).origin}${GIFT_PATH}`;
  const metadata: Record<string, string> = { kind: "gift", plan: tier.plan, recipient_email: recipientEmail, from_name: fromName };
  if (note) metadata.note = note;
  const checkoutUrl = await openCheckout(env, {
    email: null,
    cents: tier.prices[currency],
    currency,
    name: `Gift: a photo event for up to ${tier.guests} guests`,
    successUrl: `${giftUrl}?sent=1`,
    cancelUrl: giftUrl,
    metadata,
  });
  return toCheckout(checkoutUrl);
}

// Says what went wrong with a payment the host made, so the owner can find it in the logs and refund it.
function paymentProblem({ sessionId, eventId, tier, amount, currency }: Payment, planBefore: Plan | null): string | null {
  const paid = `${sessionId} for event ${eventId} paid ${price(amount, currency)} for ${tier.plan}`;
  if (planBefore === null) return `payment ${paid}, but the event no longer exists`;
  const offer = upgradeOffers(planBefore).find((candidate) => candidate.plan === tier.plan);
  if (!offer) return `payment ${paid}, but the plan stayed ${planBefore}`;
  const due = offer.due[currency];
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
  if (purchase?.kind === "event") await applyPayment(env, purchase);
  return new Response(null, { status: 204 });
}

// A refunded pack or gift loses its unused credits. A refund Stripe couldn't tell us about answers 500, so Stripe retries it.
async function applyRefund(env: Env, paymentIntent: string): Promise<Response> {
  const sessionId = (await findCreditSession(env, paymentIntent)) ?? (await findCreditCheckout(env, paymentIntent));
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

async function applyPayment(env: Env, payment: Payment): Promise<void> {
  const { planBefore, isNew } = await upgradeEvent(env, payment);
  const problem = isNew || planBefore === null ? paymentProblem(payment, planBefore) : null;
  if (problem) console.warn(problem);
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
