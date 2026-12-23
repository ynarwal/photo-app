import type { Child } from "hono/jsx";
import { APP_NAME, raw } from "../core/html";
import { Layout, renderPage, themeStyle } from "../core/layout";
import type { CompanySite } from "../core/queries";
import { themeIconUrl } from "../core/theme";
import { demoPath } from "../features/demo";
import { siteFooter } from "./landing";
import { siteBar } from "./site-menu";

const INFO_CSS = `
body.info { --pad: max(var(--space-md), calc((100% - 40rem) / 2)); max-width: none; padding: 0; }
.info .band { margin: 0; padding: 0; }
.info .band .wordmark { display: flex; align-items: center; height: calc(56px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) var(--pad) 0; border-bottom: 1px solid var(--hairline); }
.info .band .brand { height: calc(60px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) var(--pad) 0; border-bottom: 1px solid var(--hairline); }
.info .brand .wordmark.wordmark { height: auto; padding: 0; border: 0; }
.info .band h1 { margin: var(--space-xl) var(--pad) 0; font: 300 40px/1.04 var(--font-display); letter-spacing: normal; text-wrap: balance; }
@media (max-width: 599px) { .info .band h1 { font-size: 34px; } }
.info main { margin: 0 var(--pad) 48px; }
.info main h2 { margin: var(--space-xl) 0 var(--space-sm); font: 600 20px/1.25 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
.info main p, .info main li { max-width: 40rem; line-height: 1.6; text-wrap: pretty; }
.info .updated { margin-top: var(--space-sm); color: var(--faint); font-size: 13px; line-height: 1.5; }
.info .updated + p { font-size: 17px; line-height: 1.5; }
.info main a { color: inherit; text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
@media (hover: hover) { .info main a:hover { text-decoration-color: currentColor; } }
`;

type InfoPageProps = {
  title: string;
  updated: string;
  lead: string;
  // The company whose address the page is on. Its theme and app name take the place of ours, and the page says who we are.
  company: CompanySite | null;
  isHost: boolean;
  children: Child;
};

function CompanyNote({ company }: { company: CompanySite }) {
  const privacyUrl = company.theme?.privacyUrl;
  return (
    <p class="company-note">
      {APP_NAME} stores the photos on this site on behalf of {company.name}. To reach us, email <a href={`mailto:${EMAIL_FROM}`}>{EMAIL_FROM}</a>.
      {privacyUrl ? (
        <>
          {" "}
          You can also read <a href={privacyUrl}>{company.name}’s own privacy policy</a>.
        </>
      ) : null}
    </p>
  );
}

export function infoPage({ title, updated, lead, company, isHost, children }: InfoPageProps): Promise<Response> {
  const appName = company ? (company.theme?.appName ?? company.name) : APP_NAME;
  const theme = company?.theme;
  return renderPage(
    <Layout title={`${title} – ${appName}`} head={company && theme ? raw(themeStyle({ siteId: company.id, theme })) : undefined} icon={company ? themeIconUrl(company.id, company.theme) : null} css={INFO_CSS} bodyClass="info">
      <header class="band">
        {company ? <span class="wordmark">{appName}</span> : raw(siteBar({ isHost }))}
        <h1>{title}</h1>
      </header>
      <main>
        <p class="updated">Last updated {updated}</p>
        <p>{lead}</p>
        {company ? <CompanyNote company={company} /> : null}
        {children}
      </main>
      {company ? null : raw(siteFooter(demoPath("wedding")))}
    </Layout>
  );
}
