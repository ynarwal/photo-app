import { APP_NAME } from "../core/html";
import { Layout, renderPage } from "../core/layout";

export const PRIVACY_UPDATED = "12 Dec 2026";
export const PRIVACY_CONTACT = "photos@ynarwal.com";

const CSS = `
body.info { --pad: max(var(--space-md), calc((100% - 40rem) / 2)); max-width: none; padding: 0; }
.info .band { padding: calc(var(--space-md) + env(safe-area-inset-top)) var(--pad) var(--space-lg); background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); }
.info .band h1 { margin: 0; font: 800 2rem/1 var(--font-wrapper); letter-spacing: 0.01em; text-transform: uppercase; }
.info main, .info footer { margin-inline: var(--pad); }
.info main h2 { margin: var(--space-lg) 0 var(--space-sm); font-size: 1.125rem; }
.info main p, .info main li { max-width: 40rem; }
.info .updated { color: var(--muted); font-size: 0.875rem; }
.info footer { display: flex; flex-wrap: wrap; gap: var(--space-sm) var(--space-md); padding: var(--space-lg) 0 calc(var(--space-lg) + env(safe-area-inset-bottom)); color: var(--muted); font-size: 0.875rem; }
.info footer a { color: inherit; text-decoration: underline; }
`;

function PrivacyPage() {
  return (
    <Layout title={`Privacy – ${APP_NAME}`} css={CSS} bodyClass="info">
      <header class="band">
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
          <li>Likes, comments, and guestbook notes (written or voice).</li>
        </ul>

        <h2>Who can see your photos</h2>
        <p>Only people who have the event link. Without it, nobody can see an event, its photos or its thumbnails. If the host adds a password, guests need the link and the password. If the host makes the event invite-only, only invited guests get in.</p>

        <h2>Analytics and ads</h2>
        <p>Nothing goes to analytics or ad services. We don’t track you across sites and we don’t sell anything.</p>

        <h2>Email</h2>
        <p>We send sign-in links and event emails through Resend. Resend sees the address it is sending to and the message.</p>

        <h2>How long we keep things</h2>
        <p>Events and their photos are deleted for good 90 days after the event is created, or later if the host extends it. Hosts get warning emails first, so they can download everything.</p>

        <h2>Deleting sooner</h2>
        <p>Hosts can delete any photo from the event page at any time. To have a whole event and its photos deleted sooner, email <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a> from the host’s address and name the event.</p>
      </main>
      <footer>
        <b>{APP_NAME}</b>
        <a href="/">Home</a>
        <a href="/demo">Sample event</a>
      </footer>
    </Layout>
  );
}

export function privacyPage(): Promise<Response> {
  return renderPage(<PrivacyPage />);
}
