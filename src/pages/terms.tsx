import { APP_NAME } from "../core/html";
import { Layout, renderPage } from "../core/layout";

export const TERMS_UPDATED = "12 Dec 2026";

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

function TermsPage() {
  return (
    <Layout title={`Terms – ${APP_NAME}`} css={CSS} bodyClass="info">
      <header class="band">
        <h1>Terms</h1>
      </header>
      <main>
        <p class="updated">Last updated {TERMS_UPDATED}</p>
        <p>By hosting an event or adding to one, you agree to these few rules.</p>

        <h2>The service</h2>
        <p>{APP_NAME} is free and offered as is. We do our best to keep it running, but we can’t promise it will always work. Download your photos before the event expires.</p>

        <h2>Hosts and their link</h2>
        <p>Anyone with the event link can view and add photos. Hosts are responsible for who they share the link with.</p>

        <h2>What may be uploaded</h2>
        <ul>
          <li>No illegal content.</li>
          <li>No content that shows people against their will.</li>
        </ul>

        <h2>Deleting</h2>
        <p>The host can delete anything in their event. Events and their photos are deleted for good after the event expires. See <a href="/privacy">Privacy</a> for the details.</p>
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
