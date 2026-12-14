import { eventHost, sessionEmail } from "./auth";
import { clientScriptUrl } from "./client-scripts";
import { WRAPPER_FONT_FACE, WRAPPER_FONT_PRELOAD, WRAPPER_FONT_STACK } from "./fonts";
import type { EventRow } from "./expiry";
import { SHARE_ORIGIN, badRequest, escapeHtml, html, notFound, qrSvg } from "./html";
import { NOINDEX_TAG, WRAPPERS, parseWrapper } from "./wrapper";

export type Reveal = { mode: "now" } | { mode: "at"; at: number } | { mode: "never" };
export type RevealColumns = { reveal_mode: string; reveal_at: number | null };

export const REVEAL_PATH_PATTERN = /^\/host\/events\/(\d+)\/reveal$/;
export const REVEALED_SQL = "(reveal_mode = 'now' OR (reveal_mode = 'at' AND reveal_at <= ?))";
export const REVEAL_CSS = `
body.event > #reveal { margin: var(--space-sm) max(var(--space-md), calc((100% - var(--photos)) / 2)); padding: var(--space-md); background: var(--raised); border: 1px solid var(--line); border-radius: var(--radius-control); }
body.event > #reveal[hidden] { display: none; }
#reveal .lead { margin: 0; font-size: 1.0625rem; font-weight: 600; line-height: 1.3; }
#reveal .detail { margin: var(--space-xs) 0 0; color: var(--muted); font-size: 0.875rem; }
form.reveal fieldset.mode .reveal-time { margin: 0 0 var(--space-md) 36px; }
form.reveal fieldset.mode .reveal-time[hidden] { display: none; }
form.reveal fieldset.mode .reveal-time label { display: block; margin: 0 0 var(--space-sm); }
form.reveal fieldset.mode .reveal-time input { width: 100%; height: auto; min-height: 48px; margin-top: var(--space-xs); padding: 8px 12px; }
form.reveal .reveal-status { margin: 0 0 var(--space-sm); color: var(--muted); font-size: 0.875rem; }
`;

// An unreadable setting stays hidden rather than showing photos by mistake.
export function parseReveal(row: RevealColumns): Reveal {
  if (row.reveal_mode === "now") return { mode: "now" };
  if (row.reveal_mode === "at" && row.reveal_at !== null) return { mode: "at", at: row.reveal_at };
  return { mode: "never" };
}

export function isRevealed(reveal: Reveal, now = Date.now()): boolean {
  if (reveal.mode === "now") return true;
  if (reveal.mode === "never") return false;
  return reveal.at <= now;
}

export async function loadReveal(env: Env, eventId: number): Promise<Reveal> {
  const row = await env.DB.prepare("SELECT reveal_mode, reveal_at FROM events WHERE id = ?").bind(eventId).first<RevealColumns>();
  return parseReveal(row ?? { reveal_mode: "never", reveal_at: null });
}

// True when this visitor may see photos other guests added: the host always, guests once the reveal time has passed.
export async function seesEveryone(request: Request, env: Env, event: EventRow & RevealColumns): Promise<boolean> {
  if (isRevealed(parseReveal(event))) return true;
  return (await eventHost(request, env, event)) !== null;
}

function parseRevealForm(form: FormData): Reveal | null {
  const mode = form.get("reveal");
  if (mode === "now") return { mode: "now" };
  if (mode === "never") return { mode: "never" };
  if (mode !== "at") return null;
  const at = Number(form.get("reveal_at"));
  const isTime = Number.isSafeInteger(at) && at > 0;
  return isTime ? { mode: "at", at } : null;
}

export async function setReveal(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const owned = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND host_email = ?").bind(id, email).first();
  if (!owned) return notFound();
  const form = await request.formData().catch(() => null);
  const reveal = form ? parseRevealForm(form) : null;
  if (!reveal) return badRequest("Choose when guests see photos, and pick a date and time if you chose one.");
  await env.DB.prepare("UPDATE events SET reveal_mode = ?, reveal_at = ? WHERE id = ? AND host_email = ?")
    .bind(reveal.mode, reveal.mode === "at" ? reveal.at : null, id, email)
    .run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

// The browser rewrites this in the viewer's own time zone; the server only knows UTC.
export function RevealTime({ at }: { at: number }) {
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
            Date and time <input type="datetime-local" name="reveal_local" data-reveal-at={at ?? undefined} required={reveal.mode === "at"} />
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

const WAITING_STYLES = `${WRAPPER_FONT_FACE}
html, body { margin: 0; height: 100%; background: #111214; color: #f4f5f7; font-family: system-ui, sans-serif; }
main { min-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 32px; padding: 48px 24px; text-align: center; }
.name { margin: 0; padding: 12px 24px; background: var(--wrapper); font-family: ${WRAPPER_FONT_STACK}; font-weight: 800; font-size: clamp(1.5rem, 4vw, 3rem); letter-spacing: 0.02em; text-transform: uppercase; overflow-wrap: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.when { margin: 0; max-width: 24ch; font-size: clamp(1.75rem, 5vw, 3.5rem); font-weight: 700; line-height: 1.15; }
.qr { width: min(240px, 40vh); aspect-ratio: 1; background: #fff; border-radius: 12px; padding: 12px; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: 100%; }
.hint { margin: 0; font-size: 1.25rem; color: #8b8f98; }
#exit { position: fixed; right: 24px; bottom: 24px; color: #f4f5f7; background: #1c1d21; border: 1px solid #2a2c31; border-radius: 999px; padding: 12px 20px; text-decoration: none; }`;

// The slideshow runs on a screen everyone can see, so it keeps the surprise even for a signed-in host.
export function revealWaitingPage(event: EventRow, reveal: Reveal, hint: string): Response {
  const base = `/e/${event.share_token}`;
  const when = reveal.mode === "at" ? `Everyone’s photos appear ${revealTimeHtml(reveal.at)}` : "The hosts are collecting everyone’s photos";
  const revealAt = reveal.mode === "at" ? ` data-reveal-at="${reveal.at}"` : "";
  return html(`<!DOCTYPE html>
<html lang="en"${revealAt} data-reveal-mode="${reveal.mode}" data-feed="${base}/slideshow/photos">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">${NOINDEX_TAG}<title>${escapeHtml(event.name)}</title>${WRAPPER_FONT_PRELOAD}
<style>:root { --wrapper: ${WRAPPERS[parseWrapper(event.wrapper)].fill}; }
${WAITING_STYLES}</style></head>
<body>
<main>
<h1 class="name">${escapeHtml(event.name)}</h1>
<p class="when" id="waiting">${when}</p>
<div class="qr">${qrSvg(`${SHARE_ORIGIN}${base}`)}</div>
<p class="hint">${hint}</p>
</main>
<a id="exit" href="${base}">Exit</a>
<script type="module" src="${clientScriptUrl("reveal")}"></script>
</body>
</html>`);
}
