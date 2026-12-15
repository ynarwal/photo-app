import { CHEVRON_ICON, LOCK_ICON } from "./icons";
import { badRequest, raw } from "./core/html";
import { SheetHeader } from "./core/layout";
import type { OwnedEvent } from "./core/host-session";
import { DAY_MS, EVENT_LIFETIME_MS, type Plan } from "./core/event";
import { FREE_LIMIT } from "./plans";

export const UPGRADE_PATH_PATTERN = /^\/host\/events\/(\d+)\/upgrade$/;
const PAID_EVENT_LIFETIME_MS = 365 * DAY_MS;

type PaidPlan = Exclude<Plan, "before_pricing" | "free">;
type Tier = { plan: PaidPlan; guests: number; cents: number };

export const PAID_TIERS: Tier[] = [
  { plan: "guests_25", guests: 25, cents: 249 },
  { plan: "guests_50", guests: 50, cents: 749 },
  { plan: "guests_100", guests: 100, cents: 1749 },
  { plan: "guests_250", guests: 250, cents: 4499 },
  { plan: "guests_500", guests: 500, cents: 6999 },
];

export const UPGRADE_CSS = `
#upgrade-sheet form { margin: 0; }
#upgrade-sheet .tier { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 4px; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--fg); font: inherit; font-weight: 600; text-align: left; }
#upgrade-sheet form:first-of-type .tier { border-top: 0; }
#upgrade-sheet .tier .title { flex: 1; min-width: 0; }
#upgrade-sheet .tier .price { flex: none; font-variant-numeric: tabular-nums; }
#upgrade-sheet .tier svg { flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; color: var(--muted); }
#upgrade-sheet .tier:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
.upgrade-card .action .value { margin-left: auto; color: var(--muted); font-weight: 400; }
`;

// Every tier from free up, with what it costs. The landing page lists these, so it can't disagree with the upgrade sheet.
export const PRICE_LIST: { guests: number; label: string }[] = [
  { guests: FREE_LIMIT, label: "Free" },
  ...PAID_TIERS.map((tier) => ({ guests: tier.guests, label: price(tier.cents) })),
];

function price(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

type Offer = Tier & { due: number };

// The tiers above the event's plan, each priced at the difference from what the host already paid.
// Events made before pricing keep everything free, so they get no offers.
function upgradeOffers(plan: Plan): Offer[] {
  if (plan === "before_pricing") return [];
  const current = PAID_TIERS.find((tier) => tier.plan === plan);
  const paidCents = current?.cents ?? 0;
  const currentGuests = current?.guests ?? 0;
  return PAID_TIERS.filter((tier) => tier.guests > currentGuests).map((tier) => ({ ...tier, due: tier.cents - paidCents }));
}

export function UpgradeCard({ event, confirming }: { event: OwnedEvent; confirming: boolean }) {
  const offers = upgradeOffers(event.plan);
  if (!offers.length) return null;
  return (
    <div class="sharecard upgrade-card">
      <h2 class="section-label">Plan</h2>
      <div class="group">
        <button type="button" class="action" id="upgrade" data-sheet="upgrade-sheet">
          {raw(LOCK_ICON)}
          <span>Upgrade</span>
          <span class="value">From {price(offers[0]!.due)}</span>
        </button>
        {confirming ? (
          <p class="note" role="status" id="payment-confirming">
            Thanks. Stripe is confirming your payment, and your event upgrades as soon as it does.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function UpgradeSheet({ event, openOnLoad }: { event: OwnedEvent; openOnLoad: boolean }) {
  const offers = upgradeOffers(event.plan);
  if (!offers.length) return null;
  const note =
    event.plan === "free"
      ? "Pay once for this event. You also get the slideshow, the guestbook, host controls, and a year before it expires. You pay on Stripe."
      : "Make room for more guests. You pay only the difference from your current plan, on Stripe.";
  return (
    <dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load={openOnLoad ? "" : undefined}>
      <SheetHeader>
        <h2 id="upgrade-title">Upgrade</h2>
      </SheetHeader>
      <p class="note">{note}</p>
      {offers.map((tier) => (
        <form method="post" action={`/host/events/${event.id}/upgrade`}>
          <input type="hidden" name="tier" value={tier.plan} />
          <button type="submit" class="tier">
            <span class="title">Up to {tier.guests} guests</span>
            <span class="price">{price(tier.due)}</span>
            {raw(CHEVRON_ICON)}
          </button>
        </form>
      ))}
    </dialog>
  );
}

type CheckoutSession = { url?: string };

// Only Stripe's hosted page sees card details. The plan changes later, when Stripe's signed webhook confirms payment.
export async function startCheckout(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const tier = upgradeOffers(event.plan).find((offer) => offer.plan === form?.get("tier"));
  if (!tier) return badRequest("Please pick a guest tier above this event’s plan.");
  const eventUrl = `${new URL(request.url).origin}/host/events/${event.id}`;
  const params = new URLSearchParams({
    mode: "payment",
    success_url: `${eventUrl}?checkout=done`,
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
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
    body: params,
  }).catch(() => null);
  const session = res?.ok ? await res.json<CheckoutSession>().catch(() => null) : null;
  if (!session?.url) return badRequest("We couldn’t open the payment page. Please try again.", 502);
  return new Response(null, { status: 303, headers: { location: session.url } });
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

type Payment = { eventId: number; tier: Tier };

type StripeEvent = {
  type?: unknown;
  data?: { object?: { payment_status?: unknown; metadata?: { event_id?: unknown; plan?: unknown } } };
};

function parsePayment(body: string): Payment | null {
  let parsed: StripeEvent;
  try {
    parsed = JSON.parse(body) as StripeEvent;
  } catch {
    return null;
  }
  const session = parsed.data?.object;
  const isPaidCheckout = parsed.type === "checkout.session.completed" && session?.payment_status === "paid";
  if (!isPaidCheckout) return null;
  const eventId = String(session.metadata?.event_id ?? "");
  const tier = PAID_TIERS.find((candidate) => candidate.plan === session.metadata?.plan);
  if (!/^\d+$/.test(eventId) || !tier) return null;
  return { eventId: Number(eventId), tier };
}

// Moves the event up to the paid tier, keeps it a year from creation, and shows the held photos of guests who now fit inside it.
// Only ever moves up, so a repeated or late webhook changes nothing.
async function upgradeEvent(env: Env, { eventId, tier }: Payment): Promise<void> {
  const lowerPlans: Plan[] = ["free", ...PAID_TIERS.filter((other) => other.guests < tier.guests).map((other) => other.plan)];
  const placeholders = lowerPlans.map(() => "?").join(", ");
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE events SET plan = ?2,
        expires_at = MAX(COALESCE(expires_at, created_at + ${EVENT_LIFETIME_MS}), created_at + ${PAID_EVENT_LIFETIME_MS}),
        warned_60_at = CASE WHEN plan = 'free' THEN NULL ELSE warned_60_at END,
        warned_80_at = CASE WHEN plan = 'free' THEN NULL ELSE warned_80_at END
        WHERE id = ?1 AND plan IN (${placeholders})`,
    ).bind(eventId, tier.plan, ...lowerPlans),
    env.DB.prepare(
      `UPDATE photos SET held = 0 WHERE event_id = ?1 AND held = 1
        AND EXISTS (SELECT 1 FROM events WHERE id = ?1 AND plan = ?2)
        AND guest_id IN (SELECT guest_id FROM event_guests AS counted WHERE event_id = ?1
          AND (SELECT COUNT(*) FROM event_guests WHERE event_id = ?1 AND rowid < counted.rowid) < ?3)`,
    ).bind(eventId, tier.plan, tier.guests),
  ]);
}

export async function stripeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const isSigned = await isSignedByStripe(body, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET, Date.now());
  if (!isSigned) return new Response("Bad signature", { status: 400, headers: { "content-type": "text/plain" } });
  const payment = parsePayment(body);
  if (payment) await upgradeEvent(env, payment);
  return new Response(null, { status: 204 });
}
