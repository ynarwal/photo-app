import { clientScriptUrl } from "../../core/client-scripts";
import { AppBar, BACK_TO_EVENTS, HostMain } from "../../core/host-layout";
import { Layout, renderPage } from "../../core/layout";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost, percentOff, type PackCount } from "./packs";
import { PACKS_CSS } from "./packs-styles";
import { PAID_TIERS, price, type Currency, type PackCredit, type RefundablePack, type Tier } from "./tiers";

const START_EVENTS: PackCount = 5;
const START_PLAN: Tier["plan"] = "guests_100";

type PacksPageProps = {
  email: string;
  currency: Currency;
  credits: PackCredit[];
  refundable: RefundablePack[];
  returning: { arrived: number } | null;
  isRefunded: boolean;
};

export function packsPage(props: PacksPageProps): Promise<Response> {
  return renderPage(<PacksPage {...props} />);
}

function ReturnNote({ arrived }: { arrived: number }) {
  if (arrived === 0) {
    return (
      <p role="status" id="pack-confirming">
        Thanks. Stripe is confirming your payment, and your events appear here as soon as it does.
      </p>
    );
  }
  return (
    <p role="status" id="pack-done">
      Thanks, your payment went through. Your {arrived} events are ready to use.
    </p>
  );
}

function daysLeft({ daysLeft: days }: RefundablePack): string {
  return days === 1 ? "1 more day" : `${days} more days`;
}

function contents({ events, tier }: RefundablePack): string {
  return `${events} events for up to ${tier.guests} guests`;
}

function RefundOnlyPack({ pack }: { pack: RefundablePack }) {
  return (
    <form method="post" action="/host/packs/refund" class="refund">
      <input type="hidden" name="pack" value={pack.sessionId} />
      <p class="small">
        Changed your mind? You haven’t used any events from your pack, so you can get a full refund for {daysLeft(pack)}. Refunding it takes away its {contents(pack)}.
      </p>
      <button type="submit" class="secondary">
        Refund your pack
      </button>
    </form>
  );
}

function RefundPacks({ packs }: { packs: RefundablePack[] }) {
  const [only] = packs;
  if (!only) return null;
  if (packs.length === 1) return <RefundOnlyPack pack={only} />;
  return (
    <div class="refund">
      <p class="small">Changed your mind? You haven’t used any events from these packs, so you can get a full refund for each one. Refunding a pack takes away the events in it.</p>
      {packs.map((pack) => (
        <form method="post" action="/host/packs/refund" class="refund-row">
          <input type="hidden" name="pack" value={pack.sessionId} />
          <span>
            {contents(pack)} <small>{daysLeft(pack)}</small>
          </span>
          <button type="submit" class="secondary" aria-label={`Refund ${contents(pack)}`}>
            Refund
          </button>
        </form>
      ))}
    </div>
  );
}

function PrepaidEventsCard({ credits, refundable }: { credits: PackCredit[]; refundable: RefundablePack[] }) {
  const hasSomeLeft = credits.some(({ left }) => left > 0);
  return (
    <section class="card" aria-label="Your prepaid events">
      <ul id="pack-left">
        {credits.map(({ tier, left, total }) => (
          <li>
            <b>{left}</b> of {total} prepaid events left <span>for up to {tier.guests} guests</span>
          </li>
        ))}
      </ul>
      {hasSomeLeft ? <p class="small">To use one, open an event and choose Upgrade.</p> : null}
      <RefundPacks packs={refundable} />
    </section>
  );
}

// Every count is a radio button, so the form works without a script. With one, these controls move between them.
function CountSlider() {
  return (
    <div class="count-slider">
      <label for="pack-count">How many events?</label>
      <div class="stepper">
        <button type="button" class="less" aria-label="Fewer events">
          −
        </button>
        <output for="pack-count">{START_EVENTS}</output>
        <button type="button" class="more" aria-label="More events">
          +
        </button>
      </div>
      <input type="range" id="pack-count" min="0" max={PACK_COUNTS.length - 1} value={PACK_COUNTS.indexOf(START_EVENTS)} autocomplete="off" />
      <div class="ladder" role="group" aria-label="Discounts">
        {PACK_DISCOUNTS.map(({ from, percent }) => (
          <button type="button" data-from={from} data-percent={percent} aria-pressed={percent === percentOff(START_EVENTS) ? "true" : "false"}>
            <b>{percent}% off</b> from {from}
          </button>
        ))}
      </div>
    </div>
  );
}

function CountChoices() {
  return (
    <fieldset class="counts">
      <legend>How many events?</legend>
      <div class="choices">
        {PACK_COUNTS.map((events) => (
          <label>
            <input type="radio" name="events" value={events} checked={events === START_EVENTS} aria-label={`${events} events, ${percentOff(events)}% off`} />
            {events}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SizeChoices() {
  return (
    <fieldset class="guests">
      <legend>Guests at each event, at most</legend>
      <div class="choices">
        {PAID_TIERS.map((tier) => (
          <label>
            <input type="radio" name="tier" value={tier.plan} checked={tier.plan === START_PLAN} aria-label={`Up to ${tier.guests} guests`} />
            {tier.guests}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Quote({ events, tier, currency }: { events: PackCount; tier: Tier; currency: Currency }) {
  const { each, total, saved } = packCost({ events, tier }, currency);
  return (
    <p class={`quote of-${tier.plan}`}>
      <b>{price(total, currency)}</b> <span>once. That’s {price(each, currency)} an event, and you save {price(saved, currency)}.</span>
    </p>
  );
}

function BuyPack({ email, currency }: { email: string; currency: Currency }) {
  return (
    <section class="card" aria-labelledby="pack-title">
      <h2 id="pack-title">Buy events ahead, pay less for each</h2>
      <p>For planners, venues and companies. Each event has every paid feature and is kept for a year.</p>
      <form method="post" action="/host/packs" class="picker">
        <input type="hidden" name="currency" value={currency} />
        <CountSlider />
        <CountChoices />
        <SizeChoices />
        <div class="quotes">
          {PACK_COUNTS.map((events) => (
            <div class={`count of-${events}`}>
              {PAID_TIERS.map((tier) => (
                <Quote events={events} tier={tier} currency={currency} />
              ))}
            </div>
          ))}
        </div>
        <p class="settled-quote" role="status"></p>
        <button type="submit">
          Buy{" "}
          {PACK_COUNTS.map((events) => (
            <span class={`count of-${events}`}>{events}</span>
          ))}{" "}
          events
        </button>
      </form>
      <p class="small">
        Pay once, on Stripe. Unused events never expire, and they belong to {email}. Changed your mind? Get a full refund within 14 days if you haven’t used any.
      </p>
      <script type="module" src={clientScriptUrl("pack-picker")} />
    </section>
  );
}

function PacksPage({ email, currency, credits, refundable, returning, isRefunded }: PacksPageProps) {
  return (
    <Layout title="Event packs" css={PACKS_CSS} bodyClass="host">
      <AppBar title="Event packs" back={BACK_TO_EVENTS} />
      <HostMain>
        <div class="packs">
          {returning ? <ReturnNote arrived={returning.arrived} /> : null}
          {isRefunded ? (
            <p role="status" id="pack-refunded">
              Your refund is on its way. Stripe gives the money back to the card you paid with, which usually takes 5 to 10 days.
            </p>
          ) : null}
          {credits.length ? <PrepaidEventsCard credits={credits} refundable={refundable} /> : null}
          <BuyPack email={email} currency={currency} />
        </div>
      </HostMain>
    </Layout>
  );
}
