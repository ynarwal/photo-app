import type { Child } from "hono/jsx";
import { NOINDEX_TAG, SheetHeader, WRAPPERS, bodyFontPreload, parseWrapper } from "../../core/layout";
import { themeFontCss } from "../../core/theme-fonts";
import type { SiteTheme } from "../../core/theme";
import type { EventRow } from "../../core/event";
import { isRevealed, parseReveal, type Reveal, type RevealColumns } from "../../core/reveal";
import { clientScriptUrl } from "../../core/client-scripts";
import { ALBERT_FONT_FACE, ALBERT_FONT_STACK, ALUMNI_FONT_FACE, ALUMNI_FONT_STACK, JETBRAINS_MONO_FONT_FACE } from "../../fonts";
import { iconLinks, VIEWPORT_META, escapeHtml, html, qrSvg, raw } from "../../core/html";
import { originFor } from "../../core/site";
import { CHEVRON_ICON, CLOCK_ICON } from "../../icons";

export const REVEAL_STYLESHEET_CSS = `
dialog.sheet legend.visually-hidden { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

export const REVEAL_CSS = `
.event > main > #reveal { margin: var(--space-sm) max(var(--space-md), calc((100% - var(--photos)) / 2)); padding: var(--space-md); background: var(--raised); border: 1px solid var(--line); border-radius: var(--radius-control); }
.event > main > #reveal[hidden] { display: none; }
#reveal .lead { margin: 0; font-size: 1.0625rem; font-weight: 600; line-height: 1.3; }
#reveal .detail { margin: var(--space-xs) 0 0; color: var(--muted); font-size: 0.875rem; }
form.reveal fieldset.mode .reveal-time { margin: var(--space-xs) 0 var(--space-md) 32px; }
form.reveal fieldset.mode .reveal-time[hidden] { display: none; }
form.reveal fieldset.mode .reveal-time label { display: block; margin: 0 0 var(--space-sm); padding: 0; color: var(--muted); font: 600 13px/1.25 var(--font); }
form.reveal fieldset.mode .reveal-time input { width: 100%; height: auto; min-height: 52px; margin-top: var(--space-sm); padding: 0 var(--space-md); }
form.reveal .reveal-status { margin: var(--space-sm) 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
`;

// The browser rewrites this in the viewer's own time zone; the server only knows UTC.
function RevealTime({ at }: { at: number }) {
  const iso = new Date(at).toISOString();
  return (
    <time datetime={iso} data-reveal-time="">
      {iso.slice(0, 10)} at {iso.slice(11, 16)} UTC
    </time>
  );
}

function revealTimeHtml(at: number): string {
  const iso = new Date(at).toISOString();
  return `<time datetime="${iso}" data-reveal-time>${iso.slice(0, 10)} at ${iso.slice(11, 16)} UTC</time>`;
}

function RevealChoice({ value, checked, label, note }: { value: Reveal["mode"]; checked: boolean; label: string; note: string }) {
  return (
    <label>
      <input type="radio" name="reveal" value={value} checked={checked} /> {label}
      <span class="note">{note}</span>
    </label>
  );
}

export function RevealForm({ eventId, columns }: { eventId: number; columns: RevealColumns }) {
  const reveal = parseReveal(columns);
  const at = reveal.mode === "at" ? reveal.at : null;
  return (
    <form method="post" action={`/host/events/${eventId}/reveal`} class="reveal">
      <fieldset class="mode">
        <legend class="visually-hidden">When guests see photos</legend>
        <RevealChoice value="now" checked={reveal.mode === "now"} label="Right away" note="Everyone sees each photo as soon as it’s added." />
        <RevealChoice value="at" checked={reveal.mode === "at"} label="At a time I pick" note="A surprise: until then each guest sees only their own photos." />
        <div class="reveal-time" hidden={reveal.mode !== "at"}>
          <label>
            Date and time <input type="datetime-local" name="reveal_local" autocomplete="off" data-reveal-at={at ?? undefined} required={reveal.mode === "at"} />
          </label>
          <input type="hidden" name="reveal_at" value={at === null ? "" : String(at)} />
          <button type="submit">
            Save time
          </button>
        </div>
        <RevealChoice value="never" checked={reveal.mode === "never"} label="Only me" note="Guests only ever see their own photos. You see them all." />
      </fieldset>
      {at !== null ? (
        <p class="note reveal-status">
          {isRevealed(reveal) ? "Guests have seen everyone’s photos since " : "Guests see everyone’s photos "}
          <RevealTime at={at} />.
        </p>
      ) : null}
      <noscript>
        <p class="note">Turn on JavaScript to pick a time.</p>
        <button type="submit" class="secondary">
          Save
        </button>
      </noscript>
    </form>
  );
}

function revealValue(reveal: Reveal): Child {
  if (reveal.mode === "now") return "Right away";
  if (reveal.mode === "never") return "Only me";
  return <RevealTime at={reveal.at} />;
}

export function RevealRow({ columns }: { columns: RevealColumns }) {
  return (
    <button type="button" class="secondary setting-row" data-sheet="reveal-sheet">
      {raw(CLOCK_ICON)}
      <span class="title">When guests see photos</span>
      <span class="value">{revealValue(parseReveal(columns))}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

export function RevealSheet({ eventId, columns }: { eventId: number; columns: RevealColumns }) {
  return (
    <dialog id="reveal-sheet" class="sheet" aria-labelledby="reveal-sheet-title">
      <SheetHeader>
        <h2 id="reveal-sheet-title">When guests see photos</h2>
      </SheetHeader>
      <RevealForm eventId={eventId} columns={columns} />
    </dialog>
  );
}

export function RevealBand({ reveal, isHost, viewOnly, othersCount }: { reveal: Reveal; isHost: boolean; viewOnly: boolean; othersCount: number }) {
  if (reveal.mode === "now") return null;
  const isTimed = reveal.mode === "at";
  const others = othersCount === 1 ? "1 photo so far." : `${othersCount} photos so far.`;
  const othersFromGuests = othersCount === 1 ? "1 photo from other guests so far." : `${othersCount} photos from other guests so far.`;
  const lead = isHost
    ? isTimed
      ? <>Guests see each other’s photos <RevealTime at={reveal.at} />.</>
      : <>Only you see everyone’s photos.</>
    : isTimed
      ? <>Everyone’s photos appear <RevealTime at={reveal.at} />.</>
      : viewOnly
        ? <>The host is keeping these photos private.</>
        : <>The hosts are collecting everyone’s photos.</>;
  const detail = isHost
    ? "Until then each guest sees only their own."
    : viewOnly
      ? isTimed && othersCount > 0 ? others : ""
      : isTimed && othersCount > 0
        ? `You’ll see your own here until then. ${othersFromGuests}`
        : isTimed
          ? "You’ll see your own here until then."
          : "You’ll see your own here.";
  return (
    <section id="reveal" aria-label="When photos appear">
      <p class="lead">{lead}</p>
      {detail ? <p class="detail">{detail}</p> : null}
      <script type="module" src={clientScriptUrl("reveal")} />
    </section>
  );
}

const WAITING_STYLES = `${ALBERT_FONT_FACE}
${ALUMNI_FONT_FACE}
${JETBRAINS_MONO_FONT_FACE}
html, body { margin: 0; height: 100%; background: #000000; color: #e8e8e8; font-family: ${ALBERT_FONT_STACK}; }
body { border-top: 6px solid var(--wrapper); box-sizing: border-box; }
main { min-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3vh; padding: 48px 24px; text-align: center; }
.name { margin: 0; font-family: ${ALUMNI_FONT_STACK}; font-weight: 300; font-size: max(34px, min(9vh, 13vw)); line-height: 1.04; text-wrap: balance; overflow-wrap: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.when { margin: 0; max-width: 40ch; font-size: max(22px, min(4vh, 5.6vw)); font-weight: 600; line-height: 1.25; letter-spacing: -0.02em; text-wrap: balance; }
.qr { width: min(44vh, 64vw); aspect-ratio: 1; background: #ffffff; border-radius: 0.74vh; padding: 1vh; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: 100%; }
.hint { margin: 0; font-size: max(17px, 2.5vh); font-weight: 600; color: #b4b4b4; }
#exit { position: fixed; right: 24px; bottom: 24px; color: #e8e8e8; background: rgba(58, 58, 58, 0.92); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 3px; display: inline-flex; align-items: center; min-height: 44px; box-sizing: border-box; padding: 0 18px; font-size: 15px; font-weight: 600; text-decoration: none; }
#exit { margin: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) 0; }
#exit:focus-visible { outline: 2px solid #e8e8e8; outline-offset: 2px; }
body { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }`;

// The slideshow runs on a screen everyone can see, so it keeps the surprise even for a signed-in host.
// The venue screen's tab title and the colour of its top edge.
// `siteTheme` is a paid company event's theme, whose fonts the screen uses in place of ours.
export type ScreenLook = { title: string; fill: string; icon: string | null; siteTheme: SiteTheme | null };

export function revealWaitingPage(event: EventRow, reveal: Reveal, hint: string, look: ScreenLook = { title: event.name, fill: WRAPPERS[parseWrapper(event.wrapper)].fill, icon: null, siteTheme: null }): Response {
  const base = `/e/${event.share_token}`;
  const when = reveal.mode === "at" ? `Everyone’s photos appear ${revealTimeHtml(reveal.at)}` : "The hosts are collecting everyone’s photos";
  const revealAt = reveal.mode === "at" ? ` data-reveal-at="${reveal.at}"` : "";
  return html(`<!DOCTYPE html>
<html lang="en"${revealAt} data-reveal-mode="${reveal.mode}" data-feed="${base}/slideshow/photos">
<head><meta charset="utf-8">${VIEWPORT_META}<meta name="referrer" content="no-referrer">${NOINDEX_TAG}<title>${escapeHtml(look.title)}</title>${iconLinks(look.icon)}${bodyFontPreload(look.siteTheme)}
<style>:root { --wrapper: ${look.fill}; }
${WAITING_STYLES}
${look.siteTheme ? themeFontCss(look.siteTheme) : ""}</style></head>
<body>
<main>
<h1 class="name">${escapeHtml(event.name)}</h1>
<p class="when" id="waiting">${when}</p>
<div class="qr">${qrSvg(`${originFor(event)}${base}`)}</div>
<p class="hint">${hint}</p>
</main>
<a id="exit" href="${base}">Exit</a>
<script type="module" src="${clientScriptUrl("reveal")}"></script>
</body>
</html>`);
}
