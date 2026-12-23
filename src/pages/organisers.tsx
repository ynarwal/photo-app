import { clientScriptUrl } from "../core/client-scripts";
import { ALUMNI_FONT_PRELOAD, SHARE_ORIGIN, escapeHtml, previewTags, raw, safeHtml } from "../core/html";
import { Layout, renderPage } from "../core/layout";
import { demoPath } from "../features/demo";
import { PackPicker, START_PACK, type Currency } from "../features/plans";
import { COMPANY_DEMO_CSS, CompanyLooks, CompanyPhone } from "./company-demo";
import { eventFan } from "./event-fan";
import { siteFooter } from "./landing";
import { NearbyScripts } from "./nearby-scripts";
import { BUY_PACK, COMPANY, DAYS, DAYS_TITLE, ORGANISERS_DESCRIPTION, ORGANISERS_LEDE, ORGANISERS_PAGE_TITLE, ORGANISERS_TITLE } from "./organisers-copy";
import { ORGANISERS_CSS } from "./organisers-styles";
import { PRIVACY_CONTACT } from "./privacy";
import { siteBar } from "./site-menu";

type Visitor = { currency: Currency; isHost: boolean };

const HEAD = safeHtml`<meta name="description" content="${escapeHtml(ORGANISERS_DESCRIPTION)}"><link rel="canonical" href="${escapeHtml(SHARE_ORIGIN)}/organisers">${previewTags(ORGANISERS_PAGE_TITLE, ORGANISERS_DESCRIPTION)}${ALUMNI_FONT_PRELOAD}`;
const ASK_US = `mailto:${PRIVACY_CONTACT}?subject=${encodeURIComponent(COMPANY.subject)}`;

export function organisersPage({ currency, isHost }: Visitor): Promise<Response> {
  return renderPage(
    <Layout title={ORGANISERS_PAGE_TITLE} head={raw(HEAD)} css={ORGANISERS_CSS + COMPANY_DEMO_CSS} bodyClass="landing organisers">
      <header class="band">{raw(siteBar({ isHost, current: "/organisers" }))}</header>
      <main>
        <section class="org-top">
          <h1>{ORGANISERS_TITLE}</h1>
          <p>{ORGANISERS_LEDE}</p>
        </section>
        <BuyPack currency={currency} isHost={isHost} />
        <CompanyVersion />
        <EventDays />
      </main>
      {raw(siteFooter(demoPath("wedding")))}
      <NearbyScripts />
    </Layout>,
  );
}

function BuyPack({ currency, isHost }: Visitor) {
  return (
    <section class="packs offer-show flip" aria-labelledby="packs-title" data-nearby-script={clientScriptUrl("pack-picker")}>
      <div class="offer-words">
        <h2 id="packs-title">{BUY_PACK.title}</h2>
        <p>{BUY_PACK.text}</p>
        <PackPicker currency={currency} start={START_PACK} isSignedIn={isHost} />
        <p class="terms">{BUY_PACK.terms}</p>
      </div>
      {raw(eventFan())}
    </section>
  );
}

function CompanyVersion() {
  return (
    <section class="company offer-show" aria-labelledby="company-title">
      <div class="offer-words">
        <h2 id="company-title">{COMPANY.title}</h2>
        <p>{COMPANY.text}</p>
        <CompanyLooks legend={COMPANY.legend} />
        <a class="offer-act" href={ASK_US}>
          {COMPANY.link}
        </a>
        <p class="terms">{COMPANY.terms}</p>
      </div>
      <CompanyPhone />
    </section>
  );
}

function EventDays() {
  return (
    <section class="days" aria-labelledby="days-title">
      <h2 id="days-title">{DAYS_TITLE}</h2>
      <dl>
        {DAYS.map(({ when, what }) => (
          <div>
            <dt>{when}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
