import type { Child } from "hono/jsx";
import { HOST_MANIFEST_PATH, formatEventDates, installHead, photoCount, raw } from "../../core/html";
import { clientScriptUrl } from "../../core/client-scripts";
import { Layout, renderPage } from "../../core/layout";
import type { EventRow, Plan } from "../../core/event";
import { daysLeft } from "../expiry";
import { GIFT_LINES_CSS, GiftLines, planName, upgradeOffers, type UnusedGift } from "../plans";
import { Toast } from "../../core/toast";
import { CAMERA_ICON, SETTINGS_ICON } from "../../icons";
import { AppBar, HOST_THEME_COLOUR, HostMain } from "../../core/host-layout";
import { NewEventSheet, type Company } from "./new-event";

export type EventCard = EventRow & { plan: Plan; photo_count: number; waiting_count: number; cover_id: string | null; created_at: number };

type CoverCopy = "display" | "thumb";

function EventRow({ event, coverCopy }: { event: EventCard; coverCopy: CoverCopy }) {
  const isExpired = event.expires_at <= Date.now();
  const left = daysLeft(event.expires_at);
  const plan = isExpired ? null : planName(event.plan);
  const canUpgrade = !isExpired && upgradeOffers(event.plan).length > 0;
  const hostPath = `/host/events/${event.id}`;
  const cardPath = isExpired ? hostPath : `/e/${event.share_token}`;
  return (
    <div class="row-wrap">
      <a class="row" href={cardPath}>
        {event.cover_id ? (
          <img class="cover" src={`/e/${event.share_token}/photos/${event.cover_id}/${coverCopy}`} alt="" loading="lazy" />
        ) : (
          <span class="cover letter" aria-hidden="true">
            {Array.from(event.name)[0]?.toUpperCase() ?? ""}
          </span>
        )}
        <span class="text">
          <strong>{event.name}</strong>
          <small>
            <span>{formatEventDates(event)}</span> <span>{photoCount(event.photo_count)}</span>
          </small>
        </span>
      </a>
      <div class="foot">
        <div class="tags">
          {plan ? <small class="plan">{plan}</small> : null}
          {event.waiting_count > 0 ? <small class="waiting">{event.waiting_count} waiting</small> : null}
          {isExpired ? <small class="stamp">Expired</small> : null}
          {left.soon && !isExpired ? <small class="soon">{left.text}</small> : null}
        </div>
        {canUpgrade ? (
          <a class="upgrade" href={`${hostPath}/upgrade`} aria-label={`Upgrade ${event.name}`}>
            Upgrade
          </a>
        ) : null}
        <a class="manage" href={hostPath} aria-label={`Manage ${event.name}`}>
          {raw(SETTINGS_ICON)}
        </a>
      </div>
    </div>
  );
}

export const HOST_HOME_STYLESHEET_CSS = `
body.host .events { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr)); gap: 16px; }
.row-wrap { position: relative; display: flex; flex-direction: column; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); }
a.row { flex: 1; display: flex; flex-direction: column; align-items: stretch; color: var(--fg); text-decoration: none; }
a.row::after { content: ""; position: absolute; inset: 0; border-radius: var(--radius-control); }
a.row .cover { flex: none; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: var(--radius-control) var(--radius-control) 0 0; background: var(--surface-2); display: flex; align-items: center; justify-content: center; font: 200 90px/1 var(--font-display); color: var(--faint); }
a.row .text { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px 12px; }
a.row strong { color: var(--fg); font: 600 19px/1.25 var(--font); letter-spacing: -0.01em; text-wrap: pretty; overflow-wrap: anywhere; text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
a.row small { order: -1; display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 8px; color: var(--faint); font: 400 13px/1.45 var(--font); font-variant-numeric: tabular-nums; }
.row-wrap:has(.stamp) strong { color: var(--faint); }
.row-wrap .foot { display: flex; align-items: center; gap: 8px; min-height: 52px; margin: 0 16px; border-top: 1px solid color-mix(in srgb, var(--hairline) 50%, transparent); }
.row-wrap .tags { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 0; }
.row-wrap .tags small { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono); white-space: nowrap; }
.row-wrap .tags .soon { background: var(--gold); color: var(--on-gold); }
@media (hover: hover) { a.row:hover::after { background: color-mix(in srgb, var(--fg) 3%, transparent); } a.row:hover strong { text-decoration-color: currentColor; } }
a.row:active::after { background: color-mix(in srgb, var(--fg) 10%, transparent); }
`;

const HOST_HOME_CSS = `
a.row:focus-visible { outline: none; }
a.row:focus-visible::after, a.manage:focus-visible, a.upgrade:focus-visible, a.new-event:focus-visible, .empty-state a.start:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
body.host a.new-event { grid-row: 2; grid-column: 3; display: inline-flex; align-items: center; justify-content: center; min-height: 44px; margin-top: var(--space-md); padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 15px/1.2 var(--font); text-decoration: none; }
body.host a.new-event:active { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
@media (hover: hover) { body.host a.new-event:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); } }
body.host .appbar:has(a.new-event) h1 { grid-column: 1 / 3; }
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
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; justify-self: end; }
#new-sheet .new-sheet-hint { margin: 0 0 var(--space-md); color: var(--muted); font: 400 13px/1.5 var(--font); }
.event-group { margin: 0 0 var(--space-xl); }
body.host .foot a { position: relative; z-index: 1; flex: none; display: flex; align-items: center; justify-content: center; height: 44px; border-radius: var(--radius-button); }
body.host a.upgrade { padding: 0 8px; color: var(--fg); font: 600 14px/1 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
body.host a.manage { width: 44px; margin-right: -11px; color: var(--muted); }
a.manage svg { width: 22px; height: 22px; }
@media (hover: hover) { body.host .foot a:hover { background: var(--surface-2); } }
body.host .foot a:active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); }
@media (max-width: 599px) {
  body.host .past .events { grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr)); gap: 12px; }
  body.host .past a.row .cover { aspect-ratio: 4 / 3; font-size: 72px; }
  body.host .past a.row .text { padding: 10px 10px 8px; }
  body.host .past a.row strong { font-size: 15px; }
  body.host .past .foot { gap: 2px; margin: 0 10px; }
  body.host .past .tags small { padding: 0 5px; font-size: 11px; }
  body.host .past a.upgrade { display: none; }
}
@media (min-width: 900px) {
  body.host { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  body.host .events { grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: var(--space-lg) var(--space-md); }
}
`;

type EventGroupProps = { title: string; className: "upcoming" | "past"; coverCopy: CoverCopy; events: EventCard[] };

function EventGroup({ title, className, coverCopy, events }: EventGroupProps) {
  if (events.length === 0) return null;
  return (
    <section class={`event-group ${className}`} aria-label={title}>
      <h2 class="section-label">{title}</h2>
      <div class="events">
        {events.map((event) => (
          <EventRow event={event} coverCopy={coverCopy} />
        ))}
      </div>
    </section>
  );
}

// Upcoming: ends today or later, soonest first. Past: ended before today, newest first.
export function groupEvents(events: EventCard[], today: string): { upcoming: EventCard[]; past: EventCard[] } {
  const byDate = [...events].sort((a, b) => a.event_date.localeCompare(b.event_date) || a.created_at - b.created_at || a.id - b.id);
  const isOver = (event: EventCard) => (event.end_date ?? event.event_date) < today;
  return {
    upcoming: byDate.filter((event) => !isOver(event)),
    past: byDate.filter(isOver).reverse(),
  };
}

type HostHomeProps = { email: string; events: EventCard[]; assistants: Child[]; prepaidLeft: string | null; gifts: UnusedGift[]; sites: Company[] };

export function hostHomePage(props: HostHomeProps): Promise<Response> {
  return renderPage(<HostHomePage {...props} />);
}

function HostHomePage({ email, events, assistants, prepaidLeft, gifts, sites }: HostHomeProps) {
  const { upcoming, past } = groupEvents(events, new Date().toISOString().slice(0, 10));
  const barActions = (
    <>
      <form method="post" action="/logout" class="account">
        <button type="submit" class="secondary">
          Sign out
        </button>
      </form>
      {events.length ? (
        <a class="new-event" href="/host/new">
          New event
        </a>
      ) : null}
    </>
  );
  return (
    <Layout title="Host" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_HOME_CSS + GIFT_LINES_CSS} bodyClass="host">
      <AppBar title="Your events" right={barActions} />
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
            <EventGroup title="Upcoming" className="upcoming" coverCopy="display" events={upcoming} />
            <EventGroup title="Past" className="past" coverCopy="thumb" events={past} />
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
      <NewEventSheet sites={sites} />
      <Toast />
      <script type="module" src={clientScriptUrl("host-home")} />
    </Layout>
  );
}
