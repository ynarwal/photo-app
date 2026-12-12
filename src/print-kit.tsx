import { raw } from "hono/html";
import { sessionEmail } from "./auth";
import { SHARE_ORIGIN, badRequest, formatEventDate, notFound, qrSvg } from "./html";
import { clientScriptUrl } from "./client-scripts";
import { Layout, renderPage } from "./layout";
import { WRAPPERS, parseWrapper } from "./wrapper";
import { EVENT_COLUMNS, type EventRow } from "./expiry";
import { AppBar } from "./host";
import { attachmentHeader, slug } from "./photos";

export const CARDS_PATH_PATTERN = /^\/host\/events\/(\d+)\/cards$/;
const CARD_LAYOUTS = { a6: "Cards", tent: "Table tent", a4: "Welcome sign" } as const;
type CardLayout = keyof typeof CARD_LAYOUTS;
const PAPERS = { a4: "A4", letter: "US Letter" } as const;
type Paper = keyof typeof PAPERS;
const PAGE_SIZE: Record<Paper, Record<CardLayout, string>> = {
  a4: { a6: "A6", tent: "A4 landscape", a4: "A4" },
  letter: { a6: "A6", tent: "letter landscape", a4: "letter" },
};
const PAGE_ASPECT: Record<Paper, Record<CardLayout, string>> = {
  a4: { a6: "105 / 148", tent: "297 / 210", a4: "210 / 297" },
  letter: { a6: "105 / 148", tent: "11 / 8.5", a4: "8.5 / 11" },
};
const SHORT_LINK_TOKEN_CHARS = 6;
const LONG_NAME_CHARS = 32;
const KIT_LINE_MAX = 60;
export const KIT_LINE_PATH_PATTERN = /^\/host\/events\/(\d+)\/kit-line$/;

type KitEvent = EventRow & { kit_line: string | null; just_me: number; protected: number; invite_only: number };

function isCardLayout(value: string | null): value is CardLayout {
  return value !== null && Object.hasOwn(CARD_LAYOUTS, value);
}

function isPaper(value: string | null): value is Paper {
  return value !== null && Object.hasOwn(PAPERS, value);
}

function cardsCss(layout: CardLayout, paper: Paper, fill: string): string {
  return `
.tabs { display: flex; gap: 8px; overflow-x: auto; margin: 0 0 var(--space-sm); }
.tabs a { flex: none; display: inline-flex; align-items: center; min-height: 40px; padding: 0 16px; border-radius: var(--radius-pill); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; text-decoration: none; }
.kit-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-md); margin: var(--space-sm) 0 0; }
.kit-line { display: flex; flex-direction: column; gap: 6px; margin: var(--space-sm) 0 0; }
.kit-line .row { display: flex; gap: var(--space-sm); }
.kit-line input[type=text] { flex: 1; min-width: 0; }
.kit-line button { width: auto; margin: 0; padding: 0 20px; }
.kit-line .note { margin: 0; color: var(--muted); font-size: 0.875rem; }
.kit-bar .note { flex: 1 1 12rem; margin: 0; color: var(--muted); font-size: 0.875rem; }
button.print { width: auto; min-height: 48px; margin: 0; padding: 0 24px; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
.sheet { container-type: inline-size; display: flex; flex-direction: column; width: 100%; max-width: 24rem; aspect-ratio: ${PAGE_ASPECT[paper][layout]}; margin: var(--space-md) auto; background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35); overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body.host > .sheet { width: calc(100% - 2 * var(--pad)); margin: var(--space-md) auto; }
.sheet.tent { max-width: 40rem; }
.sheet.a4 { max-width: 30rem; }
.face { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: safe center; text-align: center; padding: 6cqw; }
.face.flip { transform: rotate(180deg); }
.face h2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; flex: none; font-size: 9cqw; line-height: 1.1; margin: 0; overflow-wrap: normal; text-wrap: balance; }
.face h2.long { font-size: 6.5cqw; }
.face p { margin: 1cqw 0; }
.face .when { font-size: 4cqw; }
.face .qr { flex: none; width: 55cqw; margin: 4cqw auto; line-height: 0; }
.face .qr svg { width: 100%; height: auto; }
.face .how { font-size: 4.5cqw; font-weight: 700; text-wrap: balance; }
.face .pw { font-size: 3.5cqw; }
.face .url { font-size: 3.5cqw; white-space: nowrap; }
.face .url.full { font: 700 3.2cqw/1.3 var(--font-counter); white-space: normal; }
.face .url.full span { display: block; font: 400 2.6cqw/1.3 system-ui, sans-serif; }
.sheet.tent .face + .face { border-top: 1px dashed #000; }
.sheet.a6 .face h2, .sheet.tent .face h2 { color: ${fill}; }
.sheet.tent .face { flex-direction: row; gap: 4cqw; padding: 3.5cqw 6cqw; text-align: left; }
.sheet.tent .face .qr { flex: none; width: 26cqw; margin: 0; }
.sheet.tent .face .text { flex: 1; min-width: 0; }
.sheet.tent .face h2 { -webkit-line-clamp: 2; font-size: 5cqw; }
.sheet.tent .face h2.long { font-size: 3.6cqw; }
.sheet.tent .face .when, .sheet.tent .face .how { font-size: 2.4cqw; }
.sheet.tent .face .pw { font-size: 1.8cqw; }
.sheet.tent .face .url.full { font-size: 2cqw; margin-top: 1.5cqw; }
.sheet.tent .face .url.full span { font-size: 1.5cqw; }
.sheet.a4 .band { flex: none; padding: 4cqw 6cqw; background: ${fill}; color: #fff; font: 800 5cqw/1 var(--font-wrapper); letter-spacing: 0.04em; text-transform: uppercase; text-align: center; }
.sheet.a4 .face { justify-content: space-evenly; padding: 4cqw 8cqw 6cqw; }
.sheet.a4 .face h2 { font-size: 10cqw; }
.sheet.a4 .face h2.long { font-size: 7cqw; }
.sheet.a4 .face .url.full { font-size: 3.8cqw; }
.sheet.a4 .face .url.full span { font-size: 3cqw; }
.sheet.a4 .face .qr { width: 48cqw; margin: 2cqw auto; }
@page { size: ${PAGE_SIZE[paper][layout]}; margin: 0; }
@media print {
  html, body.host { height: 100%; }
  body.host { padding: 0; background: #fff; }
  .noprint, .appbar { display: none !important; }
  body.host > .sheet { width: 100%; max-width: none; height: 100vh; aspect-ratio: auto; margin: 0; border: 0; border-radius: 0; box-shadow: none; break-inside: avoid; break-after: avoid; }
}
`;
}

function howLine(event: KitEvent): string {
  if (event.kit_line) return event.kit_line;
  if (event.invite_only === 1) return "Invited? Open the link in your invite email, or scan to get it sent again";
  if (event.just_me === 1) return "Scan to see the photos, no app needed";
  return "Scan to add your photos, no app needed";
}

function CardFace({ event, link, layout, flip }: { event: KitEvent; link: string; layout: CardLayout; flip?: boolean }) {
  const bare = link.replace(/^https?:\/\//, "");
  const shortUrl = `${bare.slice(0, -event.share_token.length + SHORT_LINK_TOKEN_CHARS)}…`;
  const linkStart = bare.slice(0, -event.share_token.length);
  const isFullLink = layout !== "a6";
  const isTent = layout === "tent";
  const isLongName = Array.from(event.name).length > LONG_NAME_CHARS;
  const text = (
    <>
      <h2 class={isLongName ? "long" : undefined}>{event.name}</h2>
      <p class="when">{formatEventDate(event.event_date)}</p>
      {isTent ? null : <div class="qr">{raw(qrSvg(link))}</div>}
      <p class="how">{howLine(event)}</p>
      {event.protected === 1 ? <p class="pw">You’ll also need the password. Ask your host.</p> : null}
      {isFullLink ? (
        <p class="url full">
          <span>Or type</span>
          {linkStart}
          <wbr />
          {event.share_token}
        </p>
      ) : (
        <p class="url">{shortUrl}</p>
      )}
    </>
  );
  if (!isTent) return <div class={flip ? "face flip" : "face"}>{text}</div>;
  return (
    <div class={flip ? "face flip" : "face"}>
      <div class="qr">{raw(qrSvg(link))}</div>
      <div class="text">{text}</div>
    </div>
  );
}

function CardsPage({ event, layout, paper }: { event: KitEvent; layout: CardLayout; paper: Paper }) {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  const kitUrl = (l: CardLayout, p: Paper) => `/host/events/${event.id}/cards?layout=${l}${p === "letter" ? "&paper=letter" : ""}`;
  const fold = layout === "tent" ? " Fold along the dashed line so it stands up and reads from both sides." : "";
  return (
    <Layout title={`Print kit · ${event.name}`} css={cardsCss(layout, paper, WRAPPERS[parseWrapper(event.wrapper)].fill)} bodyClass="host">
      <AppBar title="Print kit" />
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
          <input id="kit-line-input" name="line" type="text" maxlength={KIT_LINE_MAX} value={howLine(event)} />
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
        {layout === "a4" ? <div class="band">{event.just_me === 1 ? "See the photos" : "Share your photos"}</div> : null}
        {layout === "tent" ? <CardFace event={event} link={link} layout={layout} flip /> : null}
        <CardFace event={event} link={link} layout={layout} />
      </section>
      <script type="module" src={clientScriptUrl("print")} />
    </Layout>
  );
}

export const QR_FILE_PATH_PATTERN = /^\/host\/events\/(\d+)\/qr\.svg$/;

export async function qrFile(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare("SELECT name, share_token FROM events WHERE id = ? AND host_email = ?")
    .bind(id, email)
    .first<{ name: string; share_token: string }>();
  if (!event) return notFound();
  return new Response(qrSvg(`${SHARE_ORIGIN}/e/${event.share_token}`), {
    headers: {
      "content-type": "image/svg+xml",
      "content-disposition": attachmentHeader(`${slug(event.name, "event")}-qr.svg`),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function setKitLine(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  const line = String(form.get("line") ?? "").trim();
  if ([...line].length > KIT_LINE_MAX) return badRequest(`The line must be ${KIT_LINE_MAX} characters or fewer.`);
  const layout = String(form.get("layout") ?? "");
  const paper = String(form.get("paper") ?? "");
  const updated = await env.DB.prepare("UPDATE events SET kit_line = ? WHERE id = ? AND host_email = ?").bind(line || null, id, email).run();
  if (updated.meta.changes === 0) return notFound();
  const backLayout = isCardLayout(layout) ? layout : "a6";
  const backPaper = paper === "letter" ? "&paper=letter" : "";
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}/cards?layout=${backLayout}${backPaper}` } });
}

export async function cardsPage(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return notFound();
  const event = await env.DB.prepare(`SELECT ${EVENT_COLUMNS}, kit_line, just_me, password_hash IS NOT NULL AS protected, invite_only FROM events WHERE id = ? AND host_email = ?`)
    .bind(id, email)
    .first<KitEvent>();
  if (!event) return notFound();
  const params = new URL(request.url).searchParams;
  const askedLayout = params.get("layout");
  const askedPaper = params.get("paper");
  const layout: CardLayout = isCardLayout(askedLayout) ? askedLayout : "a6";
  const paper: Paper = isPaper(askedPaper) ? askedPaper : "a4";
  return renderPage(<CardsPage event={event} layout={layout} paper={paper} />);
}
