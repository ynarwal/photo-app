import { clientScriptUrl } from "../../core/client-scripts";
import { ALUMNI_FONT_PRELOAD, CONTACT_ADDRESS, SHARE_ORIGIN, capitalised, escapeHtml, previewTags, raw, safeHtml } from "../../core/html";
import { Layout, renderPage } from "../../core/layout";
import { siteFooter } from "../../pages/landing";
import { landingSample, samplePhotosIn } from "../../pages/landing-demo";
import { NearbyScripts } from "../../pages/nearby-scripts";
import { present } from "../../pages/present";
import { siteBar } from "../../pages/site-menu";
import { demoPath } from "../demo";
import { GIFT_EMAIL_MAX, GIFT_NAME_MAX, GIFT_NOTE_MAX, guestCount, guestRange, PAID_TIERS, price, START_PACK, type Currency, type GiftField, type GiftValues } from "../plans";
import { letterIntro, NO_NAME, tidyName } from "./gift-words";
import { GIFT_CSS } from "./styles";

type Refusal = { field: GiftField; error: string };
type GiftView = { kind: "form"; values: GiftValues; refusal: Refusal | null } | { kind: "sent" };
type Visitor = { currency: Currency; isHost: boolean };

export const EMPTY_GIFT: GiftView = { kind: "form", values: { tier: START_PACK.tier.plan, email: "", fromName: "", note: "" }, refusal: null };

const GIFT_TITLE = "Give an event as a gift: everyone.camera";
const GIFT_DESCRIPTION = "Pay for someone’s wedding or party photo sharing. Pick how many guests, add a short note and pay once. Their guests add photos with no app to install.";
const GIFT_HEAD = safeHtml`<meta name="description" content="${escapeHtml(GIFT_DESCRIPTION)}"><link rel="canonical" href="${escapeHtml(SHARE_ORIGIN)}/gift">${previewTags(GIFT_TITLE, GIFT_DESCRIPTION)}${ALUMNI_FONT_PRELOAD}`;

export function giftPage(view: GiftView, { currency, isHost }: Visitor, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={GIFT_TITLE} head={raw(GIFT_HEAD)} css={GIFT_CSS} bodyClass="landing gift">
      <header class="band">{raw(siteBar({ isHost, current: "/gift" }))}</header>
      <main>{view.kind === "sent" ? <GiftSent /> : <GiftForm values={view.values} refusal={view.refusal} currency={currency} />}</main>
      {raw(siteFooter(demoPath("wedding")))}
      <NearbyScripts />
    </Layout>,
    status,
  );
}

type GiftPresent = { from: string; title: string; note: string };

function GiftPresent({ from, title, note }: GiftPresent) {
  const shots = samplePhotosIn(landingSample("wedding"), "present");
  return <div dangerouslySetInnerHTML={{ __html: present({ shots, from: escapeHtml(from), title, note: escapeHtml(note) }) }} />;
}

function RefundLine() {
  return (
    <p class="small refund">
      An unused gift is refunded on request: email <a href={`mailto:${CONTACT_ADDRESS}`}>{CONTACT_ADDRESS}</a>.
    </p>
  );
}

function GiftSent() {
  return (
    <section class="giving sent" aria-labelledby="gift-title" data-nearby-script={clientScriptUrl("gift-sent")}>
      <div class="preview">
        <h1 id="gift-title">Your gift is on its way</h1>
        <p class="lede" role="status" id="gift-sent">
          As soon as Stripe confirms your payment, we email them about your gift, with your name and note.
        </p>
        <GiftPresent from={NO_NAME} title="A photo event, from you" note="" />
        <a class="another" href="/gift">
          Give another event
        </a>
        <RefundLine />
      </div>
    </section>
  );
}

// The size chosen shows its own words, so the letter is right without a script.
function letterTitle(name: string): string {
  const guests = PAID_TIERS.map((tier) => `<span class="guests-of of-${tier.plan}">for ${guestRange(tier.guests)}</span>`).join("");
  return `<span class="letter-who">${escapeHtml(letterIntro(name))}</span> ${guests}`;
}

function FieldError({ id, error }: { id: string; error: string }) {
  return (
    <p id={id} class="field-error" role="alert">
      {error}
    </p>
  );
}

function GiftForm({ values, refusal, currency }: { values: GiftValues; refusal: Refusal | null; currency: Currency }) {
  const errorFor = (field: GiftField) => (refusal?.field === field ? refusal.error : "");
  const invalid = (field: GiftField) => (errorFor(field) ? { "aria-invalid": "true", "aria-describedby": `${field}-error` } : {});
  const name = tidyName(values.fromName);
  return (
    <section class="giving picker" aria-labelledby="gift-title" data-nearby-script={clientScriptUrl("gift-form")}>
      <div class="preview">
        <h1 id="gift-title">Give them every photo from their day</h1>
        <p class="lede">They get an email with your name and note, then set up the event themselves and use your gift on it.</p>
        <GiftPresent from={name || NO_NAME} title={letterTitle(name)} note={values.note.trim()} />
        <p class="hint" data-needs-script hidden>
          Tap the present to see what’s inside.
        </p>
      </div>
      <form method="post" action="/gift">
        <input type="hidden" name="currency" value={currency} />
        <fieldset {...invalid("tier")}>
          <legend>How many guests will add photos?</legend>
          <div class="choices">
            {PAID_TIERS.map((tier) => (
              <label>
                <input type="radio" name="tier" value={tier.plan} checked={values.tier === tier.plan} required aria-label={`${capitalised(guestRange(tier.guests))}, ${price(tier.prices[currency], currency)}`} data-guests={guestRange(tier.guests)} />
                {guestCount(tier.guests)}
              </label>
            ))}
          </div>
        </fieldset>
        {errorFor("tier") ? <FieldError id="tier-error" error={errorFor("tier")} /> : null}
        {PAID_TIERS.map((tier) => (
          <p class={`quote of-${tier.plan}`}>
            <b>{price(tier.prices[currency], currency)}</b> once
          </p>
        ))}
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
          A note for them <small>(optional)</small>
          <textarea name="note" maxlength={GIFT_NOTE_MAX} rows={3} autocomplete="off" autofocus={refusal?.field === "note"} {...invalid("note")}>
            {values.note}
          </textarea>
        </label>
        {errorFor("note") ? <FieldError id="note-error" error={errorFor("note")} /> : null}
        <button type="submit">Continue to payment</button>
        <p class="small">You pay once, on Stripe, and type your own email there. The gift never expires.</p>
        <RefundLine />
      </form>
    </section>
  );
}
