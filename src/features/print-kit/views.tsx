import type { Child } from "hono/jsx";
import { formatEventDate, qrSvg, raw } from "../../core/html";
import { originFor } from "../../core/site";
import { clientScriptUrl } from "../../core/client-scripts";
import { Layout } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import { AppBar, HostMain } from "../../core/host-layout";
import { themeFileUrl, type SiteTheme } from "../../core/theme";

export const CARD_LAYOUTS = { a6: "Cards", tent: "Table tent", a4: "Welcome sign" } as const;
export type CardLayout = keyof typeof CARD_LAYOUTS;
export const PAPERS = { a4: "A4", letter: "US Letter" } as const;
export type Paper = keyof typeof PAPERS;
const PAGE_SIZE: Record<Paper, Record<CardLayout, string>> = {
  a4: { a6: "A6", tent: "A4 landscape", a4: "A4" },
  letter: { a6: "A6", tent: "letter landscape", a4: "letter" },
};
const PAGE_ASPECT: Record<Paper, Record<CardLayout, string>> = {
  a4: { a6: "105 / 148", tent: "297 / 210", a4: "210 / 297" },
  letter: { a6: "105 / 148", tent: "11 / 8.5", a4: "8.5 / 11" },
};
const SHORT_LINK_TOKEN_CHARS = 6;
export const LONG_NAME_CHARS = 32;
export const KIT_LINE_MAX = 60;

// The sheet's colours, stripe and the mark beside the event's name: ours, with no stripe or mark, or a company's theme.
type SheetLook = { paper: string; ink: string; muted: string; fill: string | null; mark: Child };

// Paper is white, so a company event prints in its theme's light colours, which the theme's parser checked together.
function sheetLook(event: OwnedEvent, siteTheme: SiteTheme | null): SheetLook {
  if (!siteTheme) return { paper: "#fff", ink: "#1b1b1b", muted: "#666666", fill: null, mark: null };
  const { theme } = siteTheme;
  const { background, text, mutedText, brand } = theme.colours.light;
  const mark = theme.logo ? <img class="logo" src={themeFileUrl(event.share_token, theme.logo)} alt={theme.appName} /> : <span class="logo app-name">{theme.appName}</span>;
  return { paper: background, ink: text, muted: mutedText, fill: brand, mark };
}

// The name is centred, and browsers can draw the ellipsis of a centred line past its box, so its side padding leaves room for that.
function cardsCss(layout: CardLayout, paper: Paper, look: SheetLook): string {
  const faceStripe = look.fill
    ? `.sheet.a6 .face::before, .sheet.tent .face::before { content: ""; position: absolute; top: 0; left: 33%; width: 34%; height: 1.2cqw; background: ${look.fill}; }\n`
    : "";
  const signStripe = look.fill ? ` border-top: 4cqw solid ${look.fill};` : "";
  return `
.tabs { display: flex; gap: 8px; overflow-x: auto; margin: 0 0 var(--space-sm); }
.tabs a { flex: none; display: inline-flex; align-items: center; text-decoration: none; }
.kit-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-md); margin: var(--space-md) 0 0; }
.kit-line { display: flex; flex-direction: column; gap: 8px; margin: var(--space-md) 0 0; }
.kit-line .row { display: flex; gap: var(--space-sm); }
.kit-line input[type=text] { flex: 1; min-width: 0; }
.kit-line label { margin: 0; color: var(--muted); font: 600 13px/1.25 var(--font); }
.kit-line .row input[type=text] { margin: 0; }
.kit-line button { width: auto; min-height: 52px; margin: 0; }
.kit-line .note { margin: 0; color: var(--faint); font: 400 13px/1.5 var(--font); }
.kit-bar .note { flex: 1 1 12rem; margin: 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
button.print { width: auto; min-height: 44px; margin: 0; padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); border-color: var(--accent); color: var(--accent-fg); font: 600 15px/1 var(--font); }
.sheet { container-type: inline-size; display: flex; flex-direction: column; width: 100%; max-width: 24rem; aspect-ratio: ${PAGE_ASPECT[paper][layout]}; margin: var(--space-md) auto; background: ${look.paper}; color: ${look.ink}; font-family: var(--font); border: 0; border-radius: 0; box-shadow: var(--shadow-1); overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body.host main > .sheet { width: 100%; margin: var(--space-md) auto; }
.sheet.tent { max-width: 40rem; }
.sheet.a4 { max-width: 30rem; }
.face { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: safe center; text-align: center; padding: 6cqw; }
.face.flip { transform: rotate(180deg); }
.face h2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; flex: none; font: 600 4.6cqw/1.2 var(--font); letter-spacing: -0.02em; color: ${look.ink}; max-width: calc(100% + 1em); margin: 0 -0.5em; padding: 0 0.5em; overflow-wrap: break-word; text-wrap: balance; }
.face h2.long { font-size: 4.2cqw; }
.face p { margin: 1cqw 0; line-height: 1.4; }
.face .when { order: -1; font-size: 3.2cqw; color: ${look.muted}; }
.face .qr { flex: none; width: 64cqw; margin: 3cqw auto; line-height: 0; background: #fff; }
.face .qr svg { width: 100%; height: auto; }
.face .how { font-size: 3.8cqw; font-weight: 600; line-height: 1.3; text-wrap: balance; }
.face .pw { font-size: 3.2cqw; }
.face .url { font: 500 3.2cqw/1.4 var(--mono); white-space: nowrap; }
.face .url.full { font: 500 3.2cqw/1.3 var(--mono); white-space: normal; }
.face .url.full .or { display: block; font: 400 2.6cqw/1.4 var(--font); color: ${look.muted}; }
.face .url .origin { color: ${look.muted}; }
.sheet.tent .face + .face { border-top: 1px dashed #e4e5e8; }
${faceStripe}.sheet.tent .face { flex-direction: row; gap: 4cqw; padding: 3.5cqw 6cqw; text-align: left; }
.sheet.tent .face .qr { flex: none; width: 26cqw; margin: 0; }
.sheet.tent .face .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.sheet.tent .face h2 { -webkit-line-clamp: 2; font: 300 4.4cqw/1.04 var(--font-display); letter-spacing: 0; }
.sheet.tent .face h2.long { font-size: 3.6cqw; }
.sheet.tent .face p { margin: 0.5cqw 0; }
.sheet.tent .face .when, .sheet.tent .face .how { font-size: 2.4cqw; }
.sheet.tent .face .pw { font-size: 1.8cqw; }
.sheet.tent .face .url.full { font-size: 1.8cqw; margin: 0.8cqw 0 0; }
.sheet.tent .face .url.full .or { font-size: 1.5cqw; }
.sheet.a4 .band { flex: none; padding: 4cqw 6cqw 0; background: ${look.paper};${signStripe} color: ${look.ink}; font: 600 3.6cqw/1.2 var(--font); letter-spacing: normal; text-align: center; }
.sheet .logo { flex: none; display: block; width: auto; height: auto; object-fit: contain; }
.sheet.a6 .logo { max-width: 40cqw; max-height: 7cqw; margin: 0 auto 1.5cqw; }
.sheet.a6 .face.has-logo { padding-block: 3.5cqw; }
.sheet.tent .face .title { display: flex; align-items: center; gap: 2cqw; }
.sheet.tent .face .title h2 { flex: 1; min-width: 0; }
.sheet.tent .logo { max-width: 16cqw; max-height: 5cqw; }
.sheet.a4 .band.has-logo { display: flex; align-items: center; justify-content: center; gap: 3cqw; padding-block: 3cqw 0; }
.sheet.a4 .logo { max-width: 24cqw; max-height: 7cqw; }
.sheet .logo.app-name { max-width: none; max-height: none; font: 700 3.6cqw/1.2 var(--font); letter-spacing: -0.01em; }
.sheet.a4 .face { justify-content: space-evenly; padding: 4cqw 8cqw 6cqw; }
.sheet.a4 .face h2 { font: 300 12cqw/1.04 var(--font-display); letter-spacing: 0; }
.sheet.a4 .face h2.long { font-size: 9cqw; }
.sheet.a4 .face .how { font-size: 4cqw; }
.sheet.a4 .face .url.full { font-size: 3cqw; }
.sheet.a4 .face .url.full .or { font-size: 2.4cqw; }
.sheet.a4 .face .qr { width: 46cqw; margin: 1cqw auto; }
@page { size: ${PAGE_SIZE[paper][layout]}; margin: 0; }
@media print {
  html, body.host { height: 100%; }
  body.host { padding: 0; background: #fff; }
  .noprint, .appbar, .skip-link { display: none !important; }
  body.host > #main { height: 100%; margin: 0; }
  body.host main > .sheet { width: 100%; max-width: none; height: 100vh; aspect-ratio: auto; margin: 0; border: 0; border-radius: 0; box-shadow: none; break-inside: avoid; break-after: avoid; }
}
`;
}

function howLine(event: OwnedEvent): string {
  if (event.kit_line) return event.kit_line;
  if (event.invite_only === 1) return "Invited? Open the link in your invite email, or scan to get it sent again";
  if (event.just_me === 1) return "Scan to see the photos, no app needed";
  return "Scan to add your photos, no app needed";
}

type CardFaceProps = { event: OwnedEvent; link: string; layout: CardLayout; logo: Child; flip?: boolean };

// The cards stack the logo above the name and the tent sets it beside the name; the welcome sign has it in its band instead.
function CardFace({ event, link, layout, logo, flip }: CardFaceProps) {
  const { host } = new URL(link);
  const isFullLink = layout !== "a6";
  const isTent = layout === "tent";
  const isLongName = Array.from(event.name).length > LONG_NAME_CHARS;
  const name = <h2 class={isLongName ? "long" : undefined}>{event.name}</h2>;
  const faceLogo = layout === "a4" ? null : logo;
  const title = isTent && faceLogo ? <div class="title">{faceLogo}{name}</div> : <>{faceLogo}{name}</>;
  const faceClass = ["face", flip ? "flip" : "", faceLogo ? "has-logo" : ""].filter(Boolean).join(" ");
  const text = (
    <>
      {title}
      <p class="when">{formatEventDate(event.event_date)}</p>
      {isTent ? null : <div class="qr">{raw(qrSvg(link))}</div>}
      <p class="how">{howLine(event)}</p>
      {event.protected === 1 ? <p class="pw">You’ll also need the password. Ask your host.</p> : null}
      {isFullLink ? (
        <p class="url full">
          <span class="or">Or type</span>
          <span class="origin">{host}</span>/e/
          <wbr />
          {event.share_token}
        </p>
      ) : (
        <p class="url">
          <span class="origin">{host}</span>/e/{event.share_token.slice(0, SHORT_LINK_TOKEN_CHARS)}…
        </p>
      )}
    </>
  );
  if (!isTent) return <div class={faceClass}>{text}</div>;
  return (
    <div class={faceClass}>
      <div class="qr">{raw(qrSvg(link))}</div>
      <div class="text">{text}</div>
    </div>
  );
}

export function CardsPage({ event, siteTheme, layout, paper }: { event: OwnedEvent; siteTheme: SiteTheme | null; layout: CardLayout; paper: Paper }) {
  const link = `${originFor(event)}/e/${event.share_token}`;
  const kitUrl = (l: CardLayout, p: Paper) => `/host/events/${event.id}/cards?layout=${l}${p === "letter" ? "&paper=letter" : ""}`;
  const look = sheetLook(event, siteTheme);
  const logo = look.mark;
  const fold = layout === "tent" ? " Fold along the dashed line so it stands up and reads from both sides." : "";
  return (
    <Layout title={`Print kit · ${event.name}`} css={cardsCss(layout, paper, look)} bodyClass="host">
      <AppBar title="Print kit" back={{ href: `/host/events/${event.id}`, label: event.name }} />
      <HostMain>
        <nav class="tabs noprint" aria-label="What to print">
          {(Object.keys(CARD_LAYOUTS) as CardLayout[]).map((key) => (
            <a href={kitUrl(key, paper)} aria-current={key === layout ? "page" : undefined}>
              {CARD_LAYOUTS[key]}
            </a>
          ))}
        </nav>
        {layout === "a6" ? null : (
          <nav class="tabs paper noprint" aria-label="Paper size">
            {(Object.keys(PAPERS) as Paper[]).map((key) => (
              <a href={kitUrl(layout, key)} aria-current={key === paper ? "page" : undefined}>
                {PAPERS[key]}
              </a>
            ))}
          </nav>
        )}
        <form method="post" action={`/host/events/${event.id}/kit-line`} class="kit-line noprint">
          <input type="hidden" name="layout" value={layout} />
          <input type="hidden" name="paper" value={paper} />
          <label for="kit-line-input">Line telling guests what to do</label>
          <div class="row">
            <input id="kit-line-input" name="line" type="text" autocomplete="off" maxlength={KIT_LINE_MAX} value={howLine(event)} />
            <button type="submit" class="secondary">
              Save
            </button>
          </div>
          <p class="note">Up to {KIT_LINE_MAX} characters. Used on the cards, table tent and welcome sign. Clear it to go back to the usual line.</p>
        </form>
        <div class="kit-bar noprint">
          <p class="note">Use your browser’s Print, or Save as PDF.{fold}</p>
          <button type="button" class="print">
            Print
          </button>
        </div>
        <section class={`sheet ${layout}`}>
          {layout === "a4" ? (
            <div class={logo ? "band has-logo" : "band"}>
              {logo}
              {event.just_me === 1 ? "See the photos" : "Share your photos"}
            </div>
          ) : null}
          {layout === "tent" ? <CardFace event={event} link={link} layout={layout} logo={logo} flip /> : null}
          <CardFace event={event} link={link} layout={layout} logo={logo} />
        </section>
      </HostMain>
      <script type="module" src={clientScriptUrl("print")} />
    </Layout>
  );
}
