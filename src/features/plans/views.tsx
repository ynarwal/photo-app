import { CHEVRON_ICON, LOCK_ICON } from "../../icons";
import { raw } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import { price, upgradeOffers, type CheckoutReturn } from "./tiers";

export const UPGRADE_CSS = `
#upgrade-sheet form { margin: 0; }
#upgrade-sheet .tier { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 56px; margin: 0; padding: 0; border: 0; border-top: 1px solid var(--hairline); border-radius: 0; background: transparent; color: var(--fg); font: inherit; font-weight: 600; text-align: left; }
#upgrade-sheet form:first-of-type .tier { border-top: 0; }
#upgrade-sheet .tier:active { background: var(--line); transform: none; }
#upgrade-sheet .tier .title { flex: 1; min-width: 0; }
#upgrade-sheet .tier .price { flex: none; font: 500 15px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
#upgrade-sheet .tier svg { flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; color: var(--faint); }
#upgrade-sheet .tier:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
.upgrade-card .action { min-height: 44px; }
.upgrade-card .action .value { margin-left: auto; color: var(--fg); font: 500 15px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
.upgrade-card .action { -webkit-tap-highlight-color: transparent; }
.upgrade-card .action:active { background: var(--line); }
.upgrade-card #payment-done, .upgrade-card #payment-confirming { margin: 0; padding: var(--space-sm) 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
`;

function CheckoutNote({ checkout }: { checkout: CheckoutReturn }) {
  if (checkout.kind === "confirming") {
    return (
      <p class="note" role="status" id="payment-confirming">
        Thanks. Stripe is confirming your payment, and your event upgrades as soon as it does.
      </p>
    );
  }
  return (
    <p class="note" role="status" id="payment-done">
      Thanks, your payment went through. Your event now has room for {checkout.guests} guests.
    </p>
  );
}

export function UpgradeCard({ event, checkout }: { event: OwnedEvent; checkout: CheckoutReturn | null }) {
  const offers = upgradeOffers(event.plan);
  if (!offers.length && !checkout) return null;
  return (
    <div class="sharecard upgrade-card">
      <h2 class="section-label">Plan</h2>
      <div class="group">
        {offers[0] ? (
          <button type="button" class="action" id="upgrade" data-sheet="upgrade-sheet">
            {raw(LOCK_ICON)}
            <span>Upgrade</span>
            <span class="value">From {price(offers[0].due)}</span>
          </button>
        ) : null}
        {checkout ? <CheckoutNote checkout={checkout} /> : null}
      </div>
    </div>
  );
}

export function UpgradeSheet({ event, openOnLoad }: { event: OwnedEvent; openOnLoad: boolean }) {
  const offers = upgradeOffers(event.plan);
  if (!offers.length) return null;
  const note =
    event.plan === "free"
      ? "Pay once for this event. You also get the slideshow, the guestbook, host controls, branding (your colour and a logo), and a year before it expires. You pay on Stripe."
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
