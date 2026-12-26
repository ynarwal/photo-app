import { clientScriptUrl } from "../../core/client-scripts";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import { AppBar, BACK_TO_EVENTS, HostMain } from "../../core/host-layout";
import { Layout, renderPage } from "../../core/layout";
import { PackPicker } from "./pack-picker";
import type { Pack } from "./packs";
import { PACKS_CSS } from "./packs-styles";
import { guestRange, type Currency, type PackCredit, type RefundablePack } from "./tiers";

type PacksPageProps = {
  email: string;
  currency: Currency;
  start: Pack;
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
        <script type="module" src={clientScriptUrl("payment-confirming")} />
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
  return `${events} events for ${guestRange(tier.guests)}`;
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
            <b>{left}</b> of {total} prepaid events left <span>for {guestRange(tier.guests)}</span>
          </li>
        ))}
      </ul>
      {hasSomeLeft ? <p class="small">To use one, open an event and choose Upgrade.</p> : null}
      <RefundPacks packs={refundable} />
    </section>
  );
}

function BuyPack({ email, currency, start }: { email: string; currency: Currency; start: Pack }) {
  return (
    <section class="card" aria-labelledby="pack-title">
      <h2 id="pack-title">Buy events ahead, pay less for each</h2>
      <p>For planners, venues and companies. Each event has every paid feature and is kept for {PAID_KEPT_DAYS} days after its last day.</p>
      <PackPicker currency={currency} start={start} isSignedIn />
      <p class="small">
        Pay once, on Stripe. Unused events never expire, and they belong to {email}. Changed your mind? Get a full refund within 14 days if you haven’t used any.
      </p>
      <script type="module" src={clientScriptUrl("pack-picker")} />
    </section>
  );
}

function PacksPage({ email, currency, start, credits, refundable, returning, isRefunded }: PacksPageProps) {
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
          <BuyPack email={email} currency={currency} start={start} />
        </div>
      </HostMain>
    </Layout>
  );
}
