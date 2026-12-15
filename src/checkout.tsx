import { CHEVRON_ICON, LOCK_ICON } from "./icons";
import { badRequest, raw } from "./html";
import { SheetHeader } from "./layout";
import type { Plan } from "./plans";
import type { OwnedEvent } from "./host";

export const UPGRADE_PATH_PATTERN = /^\/host\/events\/(\d+)\/upgrade$/;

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

function price(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function UpgradeCard({ event, confirming }: { event: OwnedEvent; confirming: boolean }) {
  if (event.plan !== "free") return null;
  return (
    <div class="sharecard upgrade-card">
      <h2 class="section-label">Plan</h2>
      <div class="group">
        <button type="button" class="action" id="upgrade" data-sheet="upgrade-sheet">
          {raw(LOCK_ICON)}
          <span>Upgrade</span>
          <span class="value">From {price(PAID_TIERS[0]!.cents)}</span>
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

export function UpgradeSheet({ event }: { event: OwnedEvent }) {
  if (event.plan !== "free") return null;
  return (
    <dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title">
      <SheetHeader>
        <h2 id="upgrade-title">Upgrade</h2>
      </SheetHeader>
      <p class="note">Pay once for this event. You also get the slideshow, the guestbook, host controls, and a year before it expires. You pay on Stripe.</p>
      {PAID_TIERS.map((tier) => (
        <form method="post" action={`/host/events/${event.id}/upgrade`}>
          <input type="hidden" name="tier" value={tier.plan} />
          <button type="submit" class="tier">
            <span class="title">Up to {tier.guests} guests</span>
            <span class="price">{price(tier.cents)}</span>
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
  const tier = PAID_TIERS.find((candidate) => candidate.plan === form?.get("tier"));
  if (!tier) return badRequest("Please pick a guest tier.");
  if (event.plan !== "free") return badRequest("Only a free event can upgrade here.");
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
    "line_items[0][price_data][unit_amount]": String(tier.cents),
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
