import type { Child } from "hono/jsx";
import { HOST_MANIFEST_PATH, formatEventDate, installHead, photoCount, raw, untilEvent } from "../../core/html";
import { originFor } from "../../core/site";
import { clientScriptUrl } from "../../core/client-scripts";
import { Layout, renderPage } from "../../core/layout";
import type { EventRow } from "../../core/event";
import { keptDaysLeft } from "../expiry";
import { GIFT_LINES_CSS, GiftLines, type UnusedGift } from "../plans";
import { Toast } from "../../core/toast";
import { CAMERA_ICON, COPY_ICON } from "../../icons";
import { AppBar, HOST_THEME_COLOUR, HostMain } from "../../core/host-layout";
import { NewEventSheet, type Company } from "./new-event";

export type EventCard = EventRow & { photo_count: number; waiting_count: number; cover_id: string | null; created_at: number };

function EventRow({ event }: { event: EventCard }) {
  const photos = photoCount(event.photo_count);
  const isExpired = event.expires_at <= Date.now();
  const until = untilEvent(event.event_date);
  const left = keptDaysLeft(event.expires_at);
  const link = `${originFor(event)}/e/${event.share_token}`;
  return (
    <div class={isExpired ? "row-wrap" : "row-wrap has-copy"}>
    <a class="row" href={`/host/events/${event.id}`}>
      {event.cover_id ? (
        <img class="cover" src={`/e/${event.share_token}/photos/${event.cover_id}/thumb`} alt="" loading="lazy" />
      ) : (
        <span class="cover letter" aria-hidden="true">
          {Array.from(event.name)[0]?.toUpperCase() ?? ""}
        </span>
      )}
      <span class="text">
        <strong>{event.name}</strong>
        <small>
          {formatEventDate(event.event_date)} · {until ? `${until} · ` : ""}
          {photos}
        </small>
        {event.waiting_count > 0 ? <small class="waiting">{event.waiting_count} waiting</small> : null}
        {isExpired ? <small class="stamp">Expired</small> : <small class={left.soon ? "left soon" : "left"}>{left.text}</small>}
      </span>
      <svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </a>
      {isExpired ? null : (
        <button type="button" class="copy-row" data-link={link} aria-label={`Copy link for ${event.name}`}>
          {raw(COPY_ICON)}
          <span>Copy link</span>
        </button>
      )}
    </div>
  );
}

export const HOST_HOME_STYLESHEET_CSS = `
a.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 12px; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); color: var(--fg); text-decoration: none; }
a.row .cover { flex: none; width: 48px; height: 48px; border-radius: var(--radius-button); object-fit: cover; background: var(--surface-2); display: flex; align-items: center; justify-content: center; font: 600 20px/1 var(--font); color: var(--print-white); }
a.row .cover.letter { background: var(--ink); }
@media (prefers-color-scheme: dark) { a.row .cover.letter { background: var(--surface-3); } }
a.row .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
a.row strong { color: var(--fg); font: 600 15px/1.3 var(--font); text-wrap: pretty; }
a.row small { color: var(--faint); font: 400 13px/1.45 var(--font); font-variant-numeric: tabular-nums; text-wrap: pretty; }
a.row .chev { flex: none; color: var(--faint); }
a.row:has(.stamp) strong { color: var(--faint); }
body.host .events { display: flex; flex-direction: column; gap: 8px; }
body.host a.row .stamp { align-self: flex-start; display: inline-flex; align-items: center; height: 22px; margin-top: 4px; padding: 0 7px; border-radius: var(--radius-button); background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono); letter-spacing: normal; text-transform: none; }
body.host a.row .waiting { align-self: flex-start; display: inline-flex; align-items: center; height: 22px; margin-top: 4px; padding: 0 7px; border-radius: var(--radius-button); background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono); letter-spacing: normal; text-transform: none; }
body.host a.row .soon { align-self: flex-start; display: inline-flex; align-items: center; height: 22px; margin-top: 4px; padding: 0 7px; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); }
@media (hover: hover) { a.row:hover { background: color-mix(in srgb, var(--fg) 3%, var(--raised)); } }
a.row:active { background: var(--line); }
`;

const HOST_HOME_CSS = `
body.host a.fab { position: fixed; right: calc(16px + env(safe-area-inset-right)); bottom: calc(16px + env(safe-area-inset-bottom)); width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--accent-fg); box-shadow: var(--shadow-2); z-index: 2; }
a.fab svg { width: 24px; height: 24px; }
a.row:focus-visible, a.fab:focus-visible, a.new-event:focus-visible, .empty-state a.start:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
a.new-event { display: none; }
.empty-state { margin: 48px 0 var(--space-xl); text-align: left; }
.empty-state svg { display: block; width: 28px; height: 28px; margin: 0 0 var(--space-md); color: var(--faint); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.empty-state h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); text-wrap: balance; }
.empty-state ol { margin: 0 0 var(--space-lg); padding-left: 20px; color: var(--muted); font: 400 15px/1.6 var(--font); }
.empty-state a.start { display: flex; align-items: center; justify-content: center; min-height: 52px; padding: 0 var(--space-lg); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1.2 var(--font); text-decoration: none; }
@media (min-width: 480px) { .empty-state a.start { display: inline-flex; } }
body.host .appbar:has(+ main > .who) { margin-bottom: 0; }
.feedback-link { display: inline-flex; align-items: center; min-height: 44px; margin-top: var(--space-lg); color: var(--muted); font-size: 15px; text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
@media (hover: hover) { .feedback-link:hover { color: var(--fg); } }
.who { margin: 0 0 var(--space-lg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--faint); font: 400 13px/1.5 var(--font); }
a.prepaid { display: flex; width: fit-content; align-items: center; min-height: 44px; margin: calc(-1 * var(--space-md)) 0 var(--space-sm); color: var(--fg); font: 600 14px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; }
#new-sheet .new-sheet-hint { margin: 0 0 var(--space-md); color: var(--muted); font: 400 13px/1.5 var(--font); }
.event-group { margin: 0 0 var(--space-xl); }
body.host .row-wrap { position: relative; }
body.host .has-copy a.row .text { padding-right: 92px; }
body.host .copy-row { position: absolute; right: 40px; top: 50%; translate: 0 -50%; width: 84px; min-height: 36px; margin: 0; padding: 0; border: 1px solid var(--hairline); border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); font: 600 14px/1.2 var(--font); }
body.host .copy-row::after { content: ""; position: absolute; inset: -5px -1px; }
body.host .copy-row svg { display: none; width: 20px; height: 20px; margin: 0 auto; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
body.host .copy-row:active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none; }
@media (max-width: 399px) {
  body.host .has-copy a.row .chev { display: none; }
  body.host .copy-row { right: 12px; }
}
@media (max-width: 359px) {
  body.host .has-copy a.row .text { padding-right: 52px; }
  body.host .copy-row { width: 44px; }
  body.host .copy-row svg { display: block; }
  body.host .copy-row span { display: none; }
}
@media (min-width: 900px) {
  body.host { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  body.host .events { display: grid; grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: var(--space-lg) var(--space-md); }
  body.host a.row { flex-direction: column; align-items: stretch; gap: 0; height: 100%; padding: 0; overflow: hidden; }
  body.host .row-wrap { height: 100%; }
  body.host a.row .cover { width: 100%; height: auto; aspect-ratio: 16 / 9; border-radius: 0; font: 300 54px/1 var(--font-display); }
  body.host a.row .text { padding: var(--space-md); }
  body.host a.row .chev { display: none; }
  body.host .has-copy a.row .text { padding-right: 112px; }
  body.host .copy-row { right: var(--space-md); top: auto; bottom: var(--space-md); translate: none; }
  body.host a.fab { display: none; }
  body.host a.new-event { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 18px; margin-bottom: var(--space-lg); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 15px/1.2 var(--font); text-decoration: none; }
}
`;

function EventGroup({ title, events }: { title: string; events: EventCard[] }) {
  if (events.length === 0) return null;
  return (
    <section class="event-group" aria-label={title}>
      <h2 class="section-label">{title}</h2>
      <div class="events">
        {events.map((event) => (
          <EventRow event={event} />
        ))}
      </div>
    </section>
  );
}

// Upcoming: today and later, soonest first. Past: earlier days, newest first.
export function groupEvents(events: EventCard[], today: string): { upcoming: EventCard[]; past: EventCard[] } {
  const byDate = [...events].sort((a, b) => a.event_date.localeCompare(b.event_date) || a.created_at - b.created_at || a.id - b.id);
  return {
    upcoming: byDate.filter((event) => event.event_date >= today),
    past: byDate.filter((event) => event.event_date < today).reverse(),
  };
}

type HostHomeProps = { email: string; events: EventCard[]; assistants: Child[]; prepaidLeft: string | null; gifts: UnusedGift[]; sites: Company[] };

export function hostHomePage(props: HostHomeProps): Promise<Response> {
  return renderPage(<HostHomePage {...props} />);
}

function HostHomePage({ email, events, assistants, prepaidLeft, gifts, sites }: HostHomeProps) {
  const { upcoming, past } = groupEvents(events, new Date().toISOString().slice(0, 10));
  const account = (
    <form method="post" action="/logout" class="account">
      <button type="submit" class="secondary">
        Sign out
      </button>
    </form>
  );
  return (
    <Layout title="Host" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_HOME_CSS + GIFT_LINES_CSS} bodyClass="host">
      <AppBar title="Your events" right={account} />
      <HostMain>
        <p class="who" title={`Signed in as ${email}`}>
          {email}
        </p>
        {prepaidLeft ? (
          <a class="prepaid" href="/host/packs">
            {prepaidLeft}
          </a>
        ) : null}
        <GiftLines gifts={gifts} />
        {assistants}
        {events.length ? (
          <>
            <a class="new-event" href="/host/new">
              New event
            </a>
            <EventGroup title="Upcoming" events={upcoming} />
            <EventGroup title="Past" events={past} />
          </>
        ) : (
          <section class="empty-state" aria-labelledby="empty-title">
            {raw(CAMERA_ICON)}
            <h2 id="empty-title">No events yet</h2>
            <ol>
              <li>Create an event.</li>
              <li>Print the QR code.</li>
              <li>Watch photos arrive.</li>
            </ol>
            <a class="start" href="/host/new">
              Create an event
            </a>
          </section>
        )}
        <a class="feedback-link" href="/feedback">
          Tell us what you’d change
        </a>
      </HostMain>
      {events.length ? (
        <a class="fab" href="/host/new" aria-label="New event">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
          </svg>
        </a>
      ) : null}
      <NewEventSheet sites={sites} />
      <Toast />
      <script type="module" src={clientScriptUrl("host-home")} />
    </Layout>
  );
}
