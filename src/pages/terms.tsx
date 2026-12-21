import { APP_NAME, raw, homeLink } from "../core/html";
import { Layout, renderPage } from "../core/layout";
import { FREE_LIMIT } from "../features/plans";
import { PRIVACY_CONTACT } from "./privacy";

const REFUND_DAYS = 14;
export const TERMS_UPDATED = "20 Dec 2026";

const CSS = `
body.info { --pad: max(var(--space-md), calc((100% - 40rem) / 2)); max-width: none; padding: 0; }
.info .band { margin: 0; padding: 0; }
.info .band .wordmark { display: flex; align-items: center; height: calc(56px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) var(--pad) 0; border-bottom: 1px solid var(--hairline); }
.info .band h1 { margin: var(--space-xl) var(--pad) 0; font: 300 40px/1.04 var(--font-display); letter-spacing: normal; text-wrap: balance; }
@media (max-width: 599px) { .info .band h1 { font-size: 34px; } }
.info main, .info footer { margin-inline: var(--pad); }
.info main h2 { margin: var(--space-xl) 0 var(--space-sm); font: 600 20px/1.25 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
.info main p, .info main li { max-width: 40rem; line-height: 1.6; text-wrap: pretty; }
.info .updated { margin-top: var(--space-sm); color: var(--faint); font-size: 13px; line-height: 1.5; }
.info .updated + p { font-size: 17px; line-height: 1.5; }
.info main a, .info footer a { color: inherit; text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
@media (hover: hover) { .info main a:hover, .info footer a:hover { text-decoration-color: currentColor; } }
.info footer { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-md); margin-top: 48px; padding: var(--space-lg) 0 calc(var(--space-lg) + env(safe-area-inset-bottom)); border-top: 1px solid var(--hairline); color: var(--faint); font-size: 13px; line-height: 1.5; }
.info footer a { display: inline-flex; align-items: center; min-height: 44px; }
`;

function TermsPage() {
  return (
    <Layout title={`Terms – ${APP_NAME}`} css={CSS} bodyClass="info">
      <header class="band">
        {raw(homeLink())}
        <h1>Terms</h1>
      </header>
      <main>
        <p class="updated">Last updated {TERMS_UPDATED}</p>
        <p>By hosting an event or adding to one, you agree to these few rules.</p>

        <h2>The service</h2>
        <p>{APP_NAME} is offered as is. We do our best to keep it running, but we can’t promise it will always work. Download your photos before the event expires.</p>

        <h2>Prices and payment</h2>
        <p>An event is free while up to {FREE_LIMIT} guests add photos or notes. For more guests, the host pays once for that event, at the price shown before paying. There is no subscription, and guests never pay. Payments go through Stripe, so we never see a card number.</p>

        <h2>Refunds</h2>
        <p>Changed your mind? Email us within {REFUND_DAYS} days of paying and we’ll refund you in full, as long as no more than {FREE_LIMIT} guests have added photos or notes to the event. If something we did stopped your event from working, email us at any time. A pack of events can be refunded in full within {REFUND_DAYS} days of paying, as long as none of its events have been used. A gift never expires. Until it is used, the person who paid for it can email us at any time for a full refund. None of this limits the rights you have by law.</p>

        <h2>Hosts and their link</h2>
        <p>Anyone with the event link can view and add photos. Hosts are responsible for who they share the link with.</p>

        <h2>What may be uploaded</h2>
        <ul>
          <li>No illegal content.</li>
          <li>No content that shows people against their will.</li>
        </ul>

        <h2>Deleting</h2>
        <p>The host can delete anything in their event. Events and their photos are deleted for good after the event expires. See <a href="/privacy">Privacy</a> for the details.</p>

        <h2>Contact</h2>
        <p>For help, a refund or anything else, email <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>.</p>
      </main>
      <footer>
        <b>{APP_NAME}</b>
        <a href="/">Home</a>
        <a href="/privacy">Privacy</a>
        <a href="/demo">Sample event</a>
      </footer>
    </Layout>
  );
}

export function termsPage(): Promise<Response> {
  return renderPage(<TermsPage />);
}
