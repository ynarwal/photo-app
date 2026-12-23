import type { Child } from "hono/jsx";
import { CHEVRON_ICON } from "../../icons";
import { formatCount, formatEventDate, photoCount, raw } from "../../core/html";
import { AppBar, BACK_TO_EVENTS, HostMain } from "../../core/host-layout";
import { Layout, renderPage, SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import { expiryDate } from "../expiry";
import { GUEST_LIMITS, guestTicks, PACK, packPrice, PHOTO_LIMITS, price, upgradeOffers, type CheckoutReturn, type Currency, type RefundablePack, type UnusedCredits } from "./tiers";

export const UPGRADE_CSS = `
#upgrade-sheet form { margin: 0; }
#upgrade-sheet .prepaid { margin: 0 0 var(--space-lg); }
#upgrade-sheet .prepaid button { width: 100%; min-height: 52px; margin: var(--space-sm) 0 0; font: 600 17px/1.2 var(--font); }
#upgrade-sheet .tier { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; grid-template-areas: "title price icon" "photos price icon"; align-content: center; align-items: center; column-gap: 16px; row-gap: 2px; width: 100%; min-height: 64px; margin: 0; padding: var(--space-sm) 0; border: 0; border-top: 1px solid var(--hairline); border-radius: 0; background: transparent; color: var(--fg); font: inherit; font-weight: 600; text-align: left; }
#upgrade-sheet form:first-of-type .tier { border-top: 0; }
#upgrade-sheet .tier:active { background: var(--line); transform: none; }
#upgrade-sheet .tier .title { grid-area: title; }
#upgrade-sheet .tier .photos { grid-area: photos; color: var(--muted); font: 400 14px/1.3 var(--font); }
#upgrade-sheet .tier .price { grid-area: price; font: 500 15px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
#upgrade-sheet .tier svg { grid-area: icon; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; color: var(--faint); }
#upgrade-sheet .tier:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
.upgrade-card .count { margin: 0; color: var(--faint); font: 400 14px/1.3 var(--font); }
.upgrade-card .count b { color: var(--fg); font: 500 24px/1 var(--mono); font-variant-numeric: tabular-nums; }
.upgrade-card .ticks { display: flex; gap: 3px; margin: var(--space-md) 0; }
.upgrade-card .ticks i { flex: 1; max-width: 6px; height: 16px; border-radius: 1px; background: var(--track); }
.upgrade-card .ticks i.on { background: var(--fg); }
.upgrade-card .plan-note { margin: 0; color: var(--muted); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
.upgrade-card #upgrade { display: flex; align-items: center; gap: 12px; width: auto; min-height: 44px; margin: var(--space-md) 0 0 auto; }
.upgrade-card #upgrade .value { color: var(--muted); font: 500 13px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
@media (min-width: 600px) { .upgrade-card .count b { font-size: 30px; } }
.photos-full p { margin: 0; }
.photos-full .lead { color: var(--fg); font: 600 15px/1.4 var(--font); }
.photos-full .note { margin: var(--space-xs) 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
.photos-full button { margin: var(--space-md) 0 0; }
`;

function CheckoutNote({ checkout }: { checkout: CheckoutReturn }) {
  if (checkout.kind === "confirming") {
    return (
      <p class="plan-note" role="status" id="payment-confirming">
        Thanks. Stripe is confirming your payment, and your event upgrades as soon as it does.
      </p>
    );
  }
  const THANKS = {
    prepaid: "You used a prepaid event.",
    gift: "You used your gifted event. Enjoy it!",
    upgraded: "Thanks, your payment went through.",
  };
  const thanks = THANKS[checkout.kind];
  return (
    <p class="plan-note" role="status" id="payment-done">
      {thanks} Your event now has room for {checkout.guests} guests.
    </p>
  );
}

type PlanState = { plan: OwnedEvent["plan"]; counted: number; limit: number; canUpgrade: boolean };

function planNote({ plan, counted, limit, canUpgrade }: PlanState): string {
  const isFree = plan === "free";
  const heldGuests = `Photos from guests past the ${limit}th are held for you`;
  if (counted > limit && !canUpgrade) return `${heldGuests}, so only you see them.`;
  if (counted > limit) return `${heldGuests}. ${isFree ? "Upgrade" : "Add more guests"} and everyone sees them.`;
  if (isFree) return "Upgrade for more guests, every feature and a year before it expires.";
  if (!canUpgrade) return "Every paid feature is included, and this is the biggest plan.";
  return "Every paid feature is included. There’s nothing more to pay unless you want room for more guests.";
}

type UpgradeCardProps = { event: OwnedEvent; counted: number; currency: Currency; checkout: CheckoutReturn | null };

export function UpgradeCard({ event, counted, currency, checkout }: UpgradeCardProps) {
  const limit = GUEST_LIMITS[event.plan];
  if (limit === null) return null;
  const isFree = event.plan === "free";
  const nextOffer = upgradeOffers(event.plan)[0];
  return (
    <div class="sharecard upgrade-card">
      <h2 class="section-label">{isFree ? "Free plan" : "Paid plan"}</h2>
      <p class="count">
        <b>{formatCount(counted)}</b> of {formatCount(limit)} guests
      </p>
      <div class="ticks" aria-hidden="true">
        {guestTicks(counted, limit).map((isOn) => (
          <i class={isOn ? "on" : undefined} />
        ))}
      </div>
      {checkout ? <CheckoutNote checkout={checkout} /> : <p class="plan-note">{planNote({ plan: event.plan, counted, limit, canUpgrade: nextOffer !== undefined })}</p>}
      <p class="plan-note kept">Photos are kept until {formatEventDate(expiryDate(event))}.</p>
      {nextOffer ? (
        <button type="button" class="secondary" id="upgrade" data-sheet="upgrade-sheet">
          <span>{isFree ? "Upgrade" : "Add more guests"}</span>
          <span class="value">From {price(nextOffer.due[currency], currency)}</span>
        </button>
      ) : null}
    </div>
  );
}

// Leads the page while the event has no room for another photo, since guests are turned away until the host makes room.
export function PhotosFullCard({ limit, canUpgrade }: { limit: number; canUpgrade: boolean }) {
  const waysToMakeRoom = canUpgrade
    ? "Upgrade for room for more, or open your event and delete photos you don’t need."
    : "You’re on the biggest plan, so to make room, open your event and delete photos you don’t need.";
  return (
    <div class="sharecard photos-full" id="photos-full">
      <h2 class="section-label">Photos</h2>
      <p class="lead">This event is full, so guests can’t add more photos.</p>
      <p class="note">
        It holds {photoCount(limit)}. {waysToMakeRoom}
      </p>
      {canUpgrade ? (
        <button type="button" class="secondary" id="photos-full-upgrade" data-sheet="upgrade-sheet">
          Upgrade
        </button>
      ) : null}
    </div>
  );
}

// A tier with a gift offers the gift, since spending takes the gift first.
function spendLabel({ tier, packs, gifts }: UnusedCredits, namesTier: boolean): string {
  if (gifts > 0) {
    const gift = gifts === 1 ? "Use your gifted event" : `Use 1 of your ${gifts} gifted events`;
    return `${gift} for up to ${tier.guests} guests`;
  }
  const label = packs === 1 ? "Use your last prepaid event" : `Use 1 of your ${packs} prepaid events`;
  return namesTier ? `${label} for ${tier.guests} guests` : label;
}

// With credits at more than one tier, each button names its tier so the buttons don't read the same.
export function UsePrepaidEvents({ eventId, credits }: { eventId: number; credits: UnusedCredits[] }) {
  const namesTier = credits.length > 1;
  return credits.map((credit) => (
    <form method="post" action={`/host/events/${eventId}/use-prepaid`} class="prepaid">
      <input type="hidden" name="tier" value={credit.tier.plan} />
      <p class="note">
        {credit.gifts > 0 ? "It’s a gift, already paid for." : "You’ve already paid for this."} It gives this event room for {credit.tier.guests} guests, every paid feature, and a year before it expires.
      </p>
      <button type="submit">{spendLabel(credit, namesTier)}</button>
    </form>
  ));
}

export function UpgradeSheet({ event, currency, openOnLoad, top }: { event: OwnedEvent; currency: Currency; openOnLoad: boolean; top: Child[] }) {
  const offers = upgradeOffers(event.plan);
  if (!offers.length) return null;
  const theme = event.site_id === null ? "" : "your company’s theme on every page guests see, ";
  const note =
    event.plan === "free"
      ? `Pay once for this event. You also get videos of up to 30 seconds, the slideshow, the guestbook, host controls, ${theme}and a year before it expires. You pay on Stripe.`
      : "Make room for more guests and more photos. You pay only the difference from your current plan, on Stripe.";
  return (
    <dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load={openOnLoad ? "" : undefined}>
      <SheetHeader>
        <h2 id="upgrade-title">{event.plan === "free" ? "Upgrade" : "Add more guests"}</h2>
      </SheetHeader>
      {top}
      <p class="note">{note}</p>
      {offers.map((tier) => (
        <form method="post" action={`/host/events/${event.id}/upgrade`}>
          <input type="hidden" name="tier" value={tier.plan} />
          <input type="hidden" name="currency" value={currency} />
          <button type="submit" class="tier">
            <span class="title">Up to {tier.guests} guests</span>
            <span class="price">{price(tier.due[currency], currency)}</span>
            <span class="photos">{photoCount(PHOTO_LIMITS[tier.plan])}</span>
            {raw(CHEVRON_ICON)}
          </button>
        </form>
      ))}
    </dialog>
  );
}

const PACKS_CSS = `
.packs { max-width: 40rem; }
.packs section.card { padding: 20px; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); margin: 0 0 var(--space-md); }
.packs h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); text-wrap: balance; }
.packs p { margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; overflow-wrap: anywhere; }
.packs .left { margin: 0; color: var(--faint); font-size: 14px; }
.packs .left b { color: var(--fg); font: 500 30px/1.1 var(--mono); font-variant-numeric: tabular-nums; }
.packs .small { margin: var(--space-md) 0 0; color: var(--faint); font-size: 13px; }
.packs form { margin: 0; }
.packs .refund { margin-top: var(--space-md); padding-top: var(--space-md); border-top: 1px solid var(--hairline); }
.packs .refund .small { margin: 0 0 var(--space-sm); }
.packs button[type="submit"] { width: 100%; min-height: 52px; margin: 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
`;

type PacksPageProps = {
  email: string;
  currency: Currency;
  credits: { total: number; left: number; hasArrived: boolean };
  refundable: RefundablePack[];
  isReturning: boolean;
  isRefunded: boolean;
};

export function packsPage(props: PacksPageProps): Promise<Response> {
  return renderPage(<PacksPage {...props} />);
}

function RefundPack({ pack, isOnly }: { pack: RefundablePack; isOnly: boolean }) {
  const days = pack.daysLeft === 1 ? "1 more day" : `${pack.daysLeft} more days`;
  const which = isOnly ? "your pack" : "this pack";
  return (
    <form method="post" action="/host/packs/refund" class="refund">
      <input type="hidden" name="pack" value={pack.sessionId} />
      <p class="small">
        Changed your mind? You haven’t used any events from {which}, so you can get a full refund for {days}. Its {PACK.events} events go away.
      </p>
      <button type="submit" class="secondary">
        Refund {which}
      </button>
    </form>
  );
}

function PacksPage({ email, currency, credits, refundable, isReturning, isRefunded }: PacksPageProps) {
  const isConfirming = isReturning && !credits.hasArrived;
  return (
    <Layout title="Event packs" css={PACKS_CSS} bodyClass="host">
      <AppBar title="Event packs" back={BACK_TO_EVENTS} />
      <HostMain>
        <div class="packs">
          {isConfirming ? (
            <p role="status" id="pack-confirming">
              Thanks. Stripe is confirming your payment, and your events appear here as soon as it does.
            </p>
          ) : null}
          {isReturning && credits.hasArrived ? (
            <p role="status" id="pack-done">
              Thanks, your payment went through. Your {PACK.events} events are ready to use.
            </p>
          ) : null}
          {isRefunded ? (
            <p role="status" id="pack-refunded">
              Your refund is on its way. Stripe gives the money back to the card you paid with, which usually takes 5 to 10 days.
            </p>
          ) : null}
          {credits.total > 0 ? (
            <section class="card" aria-label="Your prepaid events">
              <p class="left" id="pack-left">
                <b>{credits.left}</b> of {credits.total} prepaid events left
              </p>
              {credits.left > 0 ? <p class="small">To use one, open an event and choose Upgrade.</p> : null}
              {refundable.map((pack) => (
                <RefundPack pack={pack} isOnly={refundable.length === 1} />
              ))}
            </section>
          ) : null}
          <section class="card" aria-labelledby="pack-title">
            <h2 id="pack-title">
              {PACK.events} events for {packPrice(currency)}
            </h2>
            <p>
              For planners, venues and companies. Each event has room for {PACK.tier.guests} guests, has every paid feature and is kept for a year. You save {price(PACK.saved[currency], currency)} on paying for them one at a time.
            </p>
            <form method="post" action="/host/packs">
              <input type="hidden" name="currency" value={currency} />
              <button type="submit">Buy {PACK.events} events</button>
            </form>
            <p class="small">
              Pay once, on Stripe. Unused events never expire, and they belong to {email}. Changed your mind? Get a full refund within 14 days if you haven’t used any.
            </p>
          </section>
        </div>
      </HostMain>
    </Layout>
  );
}
