import { CHEVRON_ICON } from "../../icons";
import { clientScriptUrl } from "../../core/client-scripts";
import { capitalised, formatCount, formatEventDate, photoCount, raw } from "../../core/html";
import type { PrepaidEvents } from "../../core/feature";
import { SheetHeader } from "../../core/layout";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import type { OwnedEvent } from "../../core/host-session";
import { expiryDate } from "../expiry";
import { GUEST_LIMITS, guestRange, guestRoom, guestTicks, MOST_PHOTOS, namedPhotos, PHOTO_LIMITS, prepaidLine, price, shownGuestLimit, upgradeOffers, type CheckoutReturn, type Currency } from "./tiers";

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
#upgrade-sheet .tier .price.use { font: 600 14px/1.3 var(--font); }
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
        <script type="module" src={clientScriptUrl("payment-confirming")} />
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
      {thanks} Your event now has room for {guestRoom(checkout.guests)}.
    </p>
  );
}

type PlanState = { plan: OwnedEvent["plan"]; counted: number; limit: number; canUpgrade: boolean };

function planNote({ plan, counted, limit, canUpgrade }: PlanState): string {
  const isFree = plan === "free";
  const heldGuests = `Photos from guests past the ${limit}th are held for you`;
  if (counted > limit && !canUpgrade) return `${heldGuests}, so only you see them.`;
  if (counted > limit) return `${heldGuests}. ${isFree ? "Upgrade" : "Add more guests"} and everyone sees them.`;
  if (isFree) return `Upgrade for more guests, every feature and photos kept for ${PAID_KEPT_DAYS} days after the event.`;
  if (!canUpgrade) return "Every paid feature is included, and this is the biggest plan.";
  return "Every paid feature is included. There’s nothing more to pay unless you want room for more guests.";
}

function GuestTicks({ counted, limit }: { counted: number; limit: number }) {
  return (
    <div class="ticks" aria-hidden="true">
      {guestTicks(counted, limit).map((isOn) => (
        <i class={isOn ? "on" : undefined} />
      ))}
    </div>
  );
}

type UpgradeCardProps = { event: OwnedEvent; counted: number; currency: Currency; checkout: CheckoutReturn | null; prepaid: PrepaidEvents[] };

export function UpgradeCard({ event, counted, currency, checkout, prepaid }: UpgradeCardProps) {
  const limit = GUEST_LIMITS[event.plan];
  if (limit === null) return null;
  const shownLimit = shownGuestLimit(event.plan, counted);
  const isFree = event.plan === "free";
  const nextOffer = upgradeOffers(event.plan)[0];
  const packsLeft = prepaidLine(prepaid.map(({ guests, packs }) => ({ guests, left: packs })));
  return (
    <div class="sharecard upgrade-card">
      <h2 class="section-label">{isFree ? "Free plan" : "Paid plan"}</h2>
      <p class="count">
        <b>{formatCount(counted)}</b> {shownLimit === null ? (counted === 1 ? "guest" : "guests") : `of ${formatCount(shownLimit)} guests`}
      </p>
      {shownLimit === null ? null : <GuestTicks counted={counted} limit={shownLimit} />}
      {checkout ? <CheckoutNote checkout={checkout} /> : <p class="plan-note">{planNote({ plan: event.plan, counted, limit, canUpgrade: nextOffer !== undefined })}</p>}
      <p class="plan-note kept">Photos are kept until {formatEventDate(expiryDate(event))}.</p>
      {packsLeft ? <p class="plan-note prepaid-left">You have {packsLeft}.</p> : null}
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
function spendLabel({ guests, packs, gifts }: PrepaidEvents): string {
  if (gifts > 0) {
    const gift = gifts === 1 ? "Use your gifted event" : `Use 1 of your ${gifts} gifted events`;
    return `${gift} for ${guestRange(guests)}`;
  }
  return packs === 1 ? "Use your last prepaid event" : `Use 1 of your ${packs} prepaid events`;
}

// Credits of one size get a button of their own. With several, the sizes in the list below say which are paid for.
function PrepaidOffer({ eventId, credits }: { eventId: number; credits: PrepaidEvents[] }) {
  const [credit] = credits;
  if (!credit) return null;
  if (credits.length > 1) return <p class="note">You’ve already paid for some of these sizes. Tap one that says “Use” to give it to this event, with nothing more to pay.</p>;
  return (
    <form method="post" action={`/host/events/${eventId}/use-prepaid`} class="prepaid">
      <input type="hidden" name="tier" value={credit.plan} />
      <p class="note">
        {credit.gifts > 0 ? "It’s a gift, already paid for." : "You’ve already paid for this."} It gives this event room for {guestRoom(credit.guests)}, every paid feature, and photos kept for {PAID_KEPT_DAYS} days after the event.
      </p>
      <button type="submit">{spendLabel(credit)}</button>
    </form>
  );
}

function TierButton({ guests, cost, photos, isPrepaid = false }: { guests: number; cost: string; photos: string; isPrepaid?: boolean }) {
  return (
    <button type="submit" class="tier">
      <span class="title">{capitalised(guestRange(guests))}</span>
      <span class={isPrepaid ? "price use" : "price"}>{cost}</span>
      <span class="photos">{photos}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

function spendCost({ packs, gifts }: PrepaidEvents): string {
  if (gifts > 0) return "Use gift";
  return packs === 1 ? "Use your last" : `Use 1 of ${packs}`;
}

// A size the host holds spends what they already paid for, so picking it never charges them again.
function PrepaidTier({ eventId, credit, guests, photos }: { eventId: number; credit: PrepaidEvents; guests: number; photos: string }) {
  return (
    <form method="post" action={`/host/events/${eventId}/use-prepaid`}>
      <input type="hidden" name="tier" value={credit.plan} />
      <TierButton guests={guests} cost={spendCost(credit)} photos={photos} isPrepaid />
    </form>
  );
}

export function UpgradeSheet({ event, currency, openOnLoad, prepaid }: { event: OwnedEvent; currency: Currency; openOnLoad: boolean; prepaid: PrepaidEvents[] }) {
  const offers = upgradeOffers(event.plan);
  if (!offers.length) return null;
  const theme = event.site_id === null ? "" : "your company’s theme on every page guests see, ";
  const note =
    event.plan === "free"
      ? `Pay once for this event. You also get videos of up to 30 seconds, the slideshow, the guestbook, host controls, ${theme}and photos kept for ${PAID_KEPT_DAYS} days after the event. You pay on Stripe.`
      : "Make room for more guests and more photos. You pay only the difference from your current plan, on Stripe.";
  return (
    <dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load={openOnLoad ? "" : undefined}>
      <SheetHeader>
        <h2 id="upgrade-title">{event.plan === "free" ? "Upgrade" : "Add more guests"}</h2>
      </SheetHeader>
      <PrepaidOffer eventId={event.id} credits={prepaid} />
      <p class="note">{note}</p>
      {offers.map((tier) => {
        const credit = prepaid.find(({ plan }) => plan === tier.plan);
        const label = { guests: tier.guests, photos: namedPhotos(PHOTO_LIMITS[tier.plan]) ?? MOST_PHOTOS };
        if (credit) return <PrepaidTier eventId={event.id} credit={credit} {...label} />;
        return (
          <form method="post" action={`/host/events/${event.id}/upgrade`}>
            <input type="hidden" name="tier" value={tier.plan} />
            <input type="hidden" name="currency" value={currency} />
            <TierButton cost={price(tier.due[currency], currency)} {...label} />
          </form>
        );
      })}
    </dialog>
  );
}
