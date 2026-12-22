import { AppBar, HostMain } from "../../core/host-layout";
import { SHARE_ORIGIN, escapeHtml, previewTags, raw, safeHtml } from "../../core/html";
import { Layout, renderPage } from "../../core/layout";
import { GIFT_EMAIL_MAX, GIFT_NAME_MAX, GIFT_NOTE_MAX, type GiftField, type GiftValues } from "./gift";
import { PAID_TIERS, price, type Currency, type UnusedGift } from "./tiers";

const GIFT_CSS = `
.gift { max-width: 40rem; }
.gift .card { padding: 20px; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); margin: 0 0 var(--space-md); }
.gift h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); text-wrap: balance; }
.gift p { margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }
.gift form > label { display: block; margin: var(--space-md) 0 0; }
.gift form input, .gift form textarea { display: block; width: 100%; max-width: none; margin-top: var(--space-sm); }
.gift form textarea { min-height: 96px; resize: vertical; }
.gift fieldset.mode { margin: 0; }
.gift fieldset.mode .note { font-family: var(--mono); font-variant-numeric: tabular-nums; }
.gift form button[type="submit"] { width: 100%; min-height: 52px; margin: var(--space-lg) 0 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
.gift .small { margin: var(--space-md) 0 0; color: var(--faint); font-size: 13px; }
.gift a { color: var(--fg); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
`;

export type GiftView = { kind: "form"; values: GiftValues; refusal: { field: GiftField; error: string } | null } | { kind: "sent" };

export const EMPTY_GIFT: GiftView = { kind: "form", values: { tier: "", email: "", fromName: "", note: "" }, refusal: null };

const GIFT_TITLE = "Give an event as a gift: everyone.camera";
const GIFT_DESCRIPTION = "Pay for someone’s wedding or party photo sharing. Pick how many guests, add a short note and pay once. Their guests add photos with no app to install.";
const GIFT_HEAD = safeHtml`<meta name="description" content="${escapeHtml(GIFT_DESCRIPTION)}"><link rel="canonical" href="${escapeHtml(SHARE_ORIGIN)}/gift">${previewTags(GIFT_TITLE, GIFT_DESCRIPTION)}`;

export function giftPage(view: GiftView, currency: Currency, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={GIFT_TITLE} head={raw(GIFT_HEAD)} css={GIFT_CSS} bodyClass="host">
      <AppBar title="Give an event" />
      <HostMain>
        <div class="gift">{view.kind === "sent" ? <GiftSent /> : <GiftForm values={view.values} refusal={view.refusal} currency={currency} />}</div>
      </HostMain>
    </Layout>,
    status,
  );
}

function GiftSent() {
  return (
    <section class="card" aria-labelledby="gift-sent-title">
      <h2 id="gift-sent-title">Thanks for your gift</h2>
      <p role="status" id="gift-sent">
        As soon as Stripe confirms your payment, we email them about your gift, with your name and note.
      </p>
      <a href="/gift">Give another event</a>
    </section>
  );
}

function FieldError({ id, error }: { id: string; error: string }) {
  return (
    <p id={id} class="field-error" role="alert">
      {error}
    </p>
  );
}

function GiftForm({ values, refusal, currency }: { values: GiftValues; refusal: { field: GiftField; error: string } | null; currency: Currency }) {
  const errorFor = (field: GiftField) => (refusal?.field === field ? refusal.error : "");
  const invalid = (field: GiftField) => (errorFor(field) ? { "aria-invalid": "true", "aria-describedby": `${field}-error` } : {});
  return (
    <section class="card">
      <p>For a wedding, a birthday or any party. They get an email with your name and note, then set up the event themselves and use your gift on it. Their guests add photos from their phones, with no app to install.</p>
      <form method="post" action="/gift">
        <input type="hidden" name="currency" value={currency} />
        <fieldset class="mode" {...invalid("tier")}>
          <legend>How many guests?</legend>
          {PAID_TIERS.map((tier) => (
            <label>
              <input type="radio" name="tier" value={tier.plan} checked={values.tier === tier.plan} required /> Up to {tier.guests} guests
              <span class="note">{price(tier.prices[currency], currency)}</span>
            </label>
          ))}
        </fieldset>
        {errorFor("tier") ? <FieldError id="tier-error" error={errorFor("tier")} /> : null}
        <label>
          Their email
          <input type="email" name="email" value={values.email} maxlength={GIFT_EMAIL_MAX} autocapitalize="off" autocomplete="off" required autofocus={refusal?.field === "email"} {...invalid("email")} />
        </label>
        {errorFor("email") ? <FieldError id="email-error" error={errorFor("email")} /> : null}
        <label>
          Your name
          <input type="text" name="from_name" value={values.fromName} maxlength={GIFT_NAME_MAX} autocapitalize="words" autocomplete="off" required autofocus={refusal?.field === "fromName"} {...invalid("fromName")} />
        </label>
        {errorFor("fromName") ? <FieldError id="fromName-error" error={errorFor("fromName")} /> : null}
        <label>
          A note for them (optional)
          <textarea name="note" maxlength={GIFT_NOTE_MAX} rows={3} autocomplete="off" autofocus={refusal?.field === "note"} {...invalid("note")}>
            {values.note}
          </textarea>
        </label>
        {errorFor("note") ? <FieldError id="note-error" error={errorFor("note")} /> : null}
        <button type="submit">Continue to payment</button>
      </form>
      <p class="small">You pay once, on Stripe, and type your own email there. The gift never expires, and an unused one is refunded on request.</p>
    </section>
  );
}

export const GIFT_LINES_CSS = `
.gift-line { margin: 0 0 var(--space-md); color: var(--fg); font: 400 14px/1.5 var(--font); text-wrap: pretty; overflow-wrap: anywhere; }
`;

// What the host home says about each gift the signed-in host hasn't used yet.
export function GiftLines({ gifts }: { gifts: UnusedGift[] }) {
  return gifts.map((gift) => (
    <p class="gift-line">
      {gift.fromName} gave you an event for up to {gift.tier.guests} guests. Create an event, then use it from the event’s upgrade card.
    </p>
  ));
}
