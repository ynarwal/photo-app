import { Hono } from "hono";
import { HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { badRequest } from "../../core/html";
import { ownedEventGate, sessionEmail, type OwnedEvent } from "../../core/host-session";
import { addPackCredits, findPackCredits, spendPackCredit, upgradeEvent } from "./queries";
import { isSignedByStripe, openCheckout, parsePurchase, type Payment } from "./stripe";
import { canUsePack, PACK, price, upgradeOffers } from "./tiers";
import { packsPage } from "./views";
import type { Plan } from "../../core/event";

const PACKS_PATH = "/host/packs";

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/upgrade`, ownedEventGate(), (c) => startCheckout(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/use-prepaid`, ownedEventGate(), (c) => usePrepaidEvent(c.env, c.var.event));
routes.get(PACKS_PATH, (c) => showPacks(c.req.raw, c.env));
routes.post(PACKS_PATH, (c) => buyPack(c.req.raw, c.env));
routes.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));

function toCheckout(checkoutUrl: string | null): Response {
  if (!checkoutUrl) return badRequest("We couldn’t open the payment page. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: checkoutUrl } });
}

// The plan changes later, when Stripe's signed webhook confirms payment.
async function startCheckout(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const tier = upgradeOffers(event.plan).find((offer) => offer.plan === form?.get("tier"));
  if (!tier) return badRequest("Please pick a guest tier above this event’s plan.");
  const eventUrl = `${new URL(request.url).origin}/host/events/${event.id}`;
  const checkoutUrl = await openCheckout(env, {
    email: event.host_email,
    cents: tier.due,
    name: `Photo event for up to ${tier.guests} guests`,
    successUrl: `${eventUrl}?checkout=done&tier=${tier.plan}`,
    cancelUrl: eventUrl,
    metadata: { event_id: String(event.id), plan: tier.plan },
    reference: String(event.id),
  });
  return toCheckout(checkoutUrl);
}

async function usePrepaidEvent(env: Env, event: OwnedEvent): Promise<Response> {
  const isBigEnough = !canUsePack(event.plan);
  if (isBigEnough) return badRequest("This event already has all the room a prepaid event gives.");
  const outcome = await spendPackCredit(env, event.id, event.host_email);
  if (outcome === "none-left") return badRequest("You have no prepaid events left.");
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}?checkout=prepaid` } });
}

async function showPacks(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  const url = new URL(request.url);
  if (!email) return Response.redirect(new URL(`/login?next=${encodeURIComponent(PACKS_PATH)}`, url).href, 302);
  const boughtSession = url.searchParams.get("bought");
  const credits = await findPackCredits(env, email, boughtSession);
  return packsPage({ email, credits, isReturning: boughtSession !== null });
}

async function buyPack(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const packsUrl = `${new URL(request.url).origin}${PACKS_PATH}`;
  const checkoutUrl = await openCheckout(env, {
    email,
    cents: PACK.cents,
    name: `Pack of ${PACK.events} photo events for up to ${PACK.tier.guests} guests each`,
    // Stripe fills in the session id, which is how the page knows whether this pack has arrived.
    successUrl: `${packsUrl}?bought={CHECKOUT_SESSION_ID}`,
    cancelUrl: packsUrl,
    metadata: { kind: "pack", host_email: email },
  });
  return toCheckout(checkoutUrl);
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
  const purchase = parsePurchase(body);
  if (purchase?.kind === "pack") await addPackCredits(env, purchase);
  if (purchase?.kind === "event") await applyPayment(env, purchase);
  return new Response(null, { status: 204 });
}

async function applyPayment(env: Env, payment: Payment): Promise<void> {
  const { planBefore, isNew } = await upgradeEvent(env, payment);
  const problem = isNew || planBefore === null ? paymentProblem(payment, planBefore) : null;
  if (problem) console.warn(problem);
}
