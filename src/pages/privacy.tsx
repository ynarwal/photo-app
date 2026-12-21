import { DAY_MS, EVENT_LIFETIME_MS, PAID_EVENT_LIFETIME_MS } from "../core/event";
import { APP_NAME, raw, homeLink } from "../core/html";
import { Layout, renderPage } from "../core/layout";

export const PRIVACY_UPDATED = "20 Dec 2026";
export const PRIVACY_CONTACT = EMAIL_FROM;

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

function PrivacyPage() {
  return (
    <Layout title={`Privacy – ${APP_NAME}`} css={CSS} bodyClass="info">
      <header class="band">
        {raw(homeLink())}
        <h1>Privacy</h1>
      </header>
      <main>
        <p class="updated">Last updated {PRIVACY_UPDATED}</p>
        <p>Hosts trust this app with their guests’ photos. Here is what happens to them.</p>

        <h2>What we store</h2>
        <ul>
          <li>For each event: its name and date.</li>
          <li>For each host: their email address.</li>
          <li>For each guest: the name they type in, which is shown next to what they add.</li>
          <li>The photos guests upload, and the thumbnails we make from them.</li>
          <li>Where each photo was taken, if the host turns that on and the guest’s phone shares it.</li>
          <li>Likes, comments, and guestbook notes (written or voice).</li>
          <li>For each payment: the amount, what it was for and Stripe’s reference for it. Never a card number.</li>
          <li>For each pack of events a host buys: their email address, and which events they used it on. We keep this after those events are deleted, so we know how many are left. Also the logo and colour they save for their events, until they remove them.</li>
          <li>For each event given as a gift: the email address of the person it’s for, the giver’s name and note, and which event it was used on. We keep this after that event is deleted. Stripe holds the giver’s email address and card details, not us.</li>
        </ul>

        <h2>Who can see your photos</h2>
        <p>Only people who have the event link. Without it, nobody can see an event, its photos or its thumbnails. If the host adds a password, guests need the link and the password. If the host makes the event invite-only, only invited guests get in.</p>

        <h2>Details inside a photo</h2>
        <p>Phones can save details inside a photo, such as when and where it was taken. We keep most photos exactly as they were uploaded, so anyone who can download the original may be able to see those details. To keep a place private, remove the location from the photo before you add it.</p>

        <h2>AI photo check</h2>
        <p>A host can have new photos checked for anything inappropriate. It is off unless the host turns it on. Then an AI model run by Cloudflare checks a small copy of each new photo guests add. Cloudflare doesn’t keep it or train on it.</p>

        <h2>AI assistant for hosts</h2>
        <p>When a host asks the AI assistant to set up or change an event, an AI model run by Cloudflare reads what the host typed, the event’s settings and how many photos and guests it has. It doesn’t see photos, guests’ names or anything guests write.</p>

        <h2>Finding photos you’re in</h2>
        <p>A host can let guests find the photos they’re in. It is off unless the host turns it on, and a guest uses it only by taking a selfie. Their own phone then looks at every face in the event’s photos they can already open, keeps the ones that look like them and forgets the rest. The selfie and the face data stay on that phone: we never receive them. So a long check can carry on later, the phone keeps the numbers that describe the guest’s own face and which photos it has checked and found, for that event only. It never keeps the selfie or anyone else’s face. We only store that the guest turned it on. Turning it off deletes that and everything the phone kept, and if the host turns it off, the phone deletes it on the next visit.</p>

        <h2>Analytics and ads</h2>
        <p>Nothing goes to analytics or ad services. We don’t track you across sites and we don’t sell your data.</p>

        <h2>Payments</h2>
        <p>When a host pays for a bigger event, they pay on Stripe’s own page. We send Stripe the host’s email address, the size of the event and the price. Stripe collects the card details and handles them under its own privacy policy. Someone giving an event as a gift pays on Stripe’s page too, and types their own email address there. We send Stripe the size of the event, the price, the email address of the person it’s for, and the giver’s name and note. Guests never pay, so nothing about them goes to Stripe.</p>

        <h2>Email</h2>
        <p>We send sign-in links and event emails through Resend. Resend sees the address it is sending to and the message.</p>

        <h2>How long we keep things</h2>
        <p>Events and their photos are deleted for good {EVENT_LIFETIME_MS / DAY_MS} days after the event is created, or {PAID_EVENT_LIFETIME_MS / DAY_MS} days after for a paid event, and later if the host extends it. Our record of a payment is deleted with its event. Records of packs and gifts are kept, so a used one stays used. Stripe keeps its own. Hosts get warning emails first, so they can download everything.</p>

        <h2>Deleting sooner</h2>
        <p>Hosts can delete any photo from the event page at any time. To have a whole event and its photos deleted sooner, email <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a> from the host’s address and name the event.</p>
      </main>
      <footer>
        <b>{APP_NAME}</b>
        <a href="/">Home</a>
        <a href="/terms">Terms</a>
        <a href="/demo">Sample event</a>
      </footer>
    </Layout>
  );
}

export function privacyPage(): Promise<Response> {
  return renderPage(<PrivacyPage />);
}
