import { HOST_MANIFEST_PATH, SHARE_ORIGIN, formatEventDate, installHead, photoCount, raw, untilEvent } from "../../core/html";
import { clientScriptUrl } from "../../core/client-scripts";
import { Layout, WRAPPERS, parseWrapper, renderPage, SheetHeader } from "../../core/layout";
import type { EventRow } from "../../core/event";
import { daysLeft } from "../expiry";
import { Toast } from "../../core/toast";
import { AppBar, HOST_THEME_COLOUR } from "../../core/host-layout";

export const EVENT_NAME_MAX = 200;

export type EventCard = EventRow & { photo_count: number; waiting_count: number; cover_id: string | null; created_at: number };

function EventRow({ event }: { event: EventCard }) {
  const photos = photoCount(event.photo_count);
  const isExpired = event.expires_at <= Date.now();
  const until = untilEvent(event.event_date);
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  return (
    <div class={isExpired ? "row-wrap" : "row-wrap has-copy"}>
    <a class="row" href={`/host/events/${event.id}`}>
      {event.cover_id ? (
        <img class="cover" src={`/e/${event.share_token}/photos/${event.cover_id}/thumb`} style={`border-left: 4px solid ${WRAPPERS[parseWrapper(event.wrapper)].fill}`} alt="" loading="lazy" />
      ) : (
        <span class="cover letter" style={`background: ${WRAPPERS[parseWrapper(event.wrapper)].fill}`} aria-hidden="true">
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
        {isExpired ? <small class="stamp">Expired</small> : <small class="left">{daysLeft(event.expires_at).text}</small>}
      </span>
      <svg class="chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </a>
      {isExpired ? null : (
        <button type="button" class="copy-row" data-link={link} aria-label={`Copy link for ${event.name}`}>
          Copy
        </button>
      )}
    </div>
  );
}

export const HOST_HOME_STYLESHEET_CSS = `
a.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 8px 0; color: var(--fg); text-decoration: none; }
a.row .cover { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700; color: var(--fg); }
a.row .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
a.row strong { font-size: 17px; }
a.row small { color: var(--muted); font-size: 13px; }
a.row .chev { flex: none; color: var(--muted); }
body.host .events { display: flex; flex-direction: column; gap: var(--space-sm); }
body.host a.row { gap: var(--space-md); min-height: 72px; padding: var(--space-sm) var(--space-md) var(--space-sm) var(--space-sm); background: var(--raised); border-radius: var(--radius-control); color: var(--fg); }
body.host a.row .cover { border-radius: 0; }
body.host a.row strong { font-weight: 600; line-height: 1.3; }
body.host a.row .stamp { align-self: flex-start; margin-top: 2px; padding: 0 var(--space-sm); border: 1px solid var(--void-red); border-radius: var(--radius-counter); color: var(--danger-text); font: 700 0.8125rem/1.5 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
body.host a.fab { background: var(--wrapper-cobalt); color: var(--print-white); }
`;

const HOST_HOME_CSS = `
a.fab { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--accent-fg); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); z-index: 2; }
a.fab svg { width: 28px; height: 28px; }
a.new-event { display: none; }
.empty-state { margin: var(--space-xl) 0; text-align: center; }
.empty-state h2 { margin: 0 0 var(--space-md); }
.empty-state ol { display: inline-block; margin: 0 0 var(--space-lg); padding-left: var(--space-lg); text-align: left; color: var(--muted); }
.empty-state a.start { display: flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); border-radius: var(--radius-control); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; }
.who { margin: 0 0 var(--space-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; }
.new-sheet-hint { margin: 0 0 var(--space-sm); color: var(--muted); }
.event-group { margin: 0 0 var(--space-lg); }
body.host .row-wrap { position: relative; }
body.host .has-copy a.row { padding-right: 96px; }
body.host .copy-row { position: absolute; right: 28px; top: 50%; transform: translateY(-50%); min-width: 44px; min-height: 44px; padding: 0 var(--space-sm); border: 1px solid var(--line); border-radius: var(--radius-pill); background: var(--bg); color: var(--link); font-weight: 700; }
body.host a.row .cover.letter { color: var(--print-white); }
body.host a.row .text small:not(.stamp) { font-size: 1rem; line-height: 1.5; }
body.host a.row .text small.waiting { align-self: flex-start; padding: 0 var(--space-sm); border-radius: var(--radius-pill); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; }
@media (min-width: 900px) {
  body.host { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  body.host .events { display: grid; grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: var(--space-md); }
  body.host a.row { flex-direction: column; align-items: stretch; gap: 0; padding: 0; overflow: hidden; }
  body.host a.row .cover { width: 100%; height: auto; aspect-ratio: 16 / 9; font-size: 3rem; }
  body.host a.row .text { padding: var(--space-md); }
  body.host a.row .chev { display: none; }
  body.host .has-copy a.row { padding-right: 0; }
  body.host .copy-row { right: var(--space-sm); top: var(--space-sm); transform: none; }
  a.fab { display: none; }
  body.host a.new-event { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 var(--space-lg); margin-bottom: var(--space-md); border-radius: var(--radius-pill); background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; }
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

export function hostHomePage(email: string, events: EventCard[]): Promise<Response> {
  return renderPage(<HostHomePage email={email} events={events} />);
}

function HostHomePage({ email, events }: { email: string; events: EventCard[] }) {
  const { upcoming, past } = groupEvents(events, new Date().toISOString().slice(0, 10));
  const account = (
    <form method="post" action="/logout" class="account">
      <button type="submit" class="secondary">
        Sign out
      </button>
    </form>
  );
  return (
    <Layout title="Host" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_HOME_CSS} bodyClass="host">
      <AppBar title="Your events" right={account} />
      <p class="who" title={`Signed in as ${email}`}>
        {email}
      </p>
      <a class="new-event" href="/host/new">
        New event
      </a>
      {events.length ? (
        <>
          <EventGroup title="Upcoming" events={upcoming} />
          <EventGroup title="Past" events={past} />
        </>
      ) : (
        <section class="empty-state" aria-labelledby="empty-title">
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
      <a class="fab" href="/host/new" aria-label="New event">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
        </svg>
      </a>
      <NewEventSheet />
      <Toast />
      <script type="module" src={clientScriptUrl("host-home")} />
    </Layout>
  );
}

function NewEventPage({ error, field, values }: { error: string; field: "name" | "date"; values: { name: string; date: string } }) {
  const nameError = error && field === "name" ? error : "";
  const dateError = error && field === "date" ? error : "";
  return (
    <Layout title="New event" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} bodyClass="host">
      <AppBar title="New event" />
      <form method="post" action="/host" class="card">
        <label>
          Event name{" "}
          <input
            type="text"
            name="name"
            autofocus={!error || field === "name"}
            enterkeyhint="next"
            autocapitalize="words"
            value={values.name}
            maxlength={EVENT_NAME_MAX}
            required
            autocomplete="off"
            aria-invalid={nameError ? "true" : undefined}
            aria-describedby={nameError ? "name-error" : undefined}
          />
        </label>
        {nameError ? (
          <p id="name-error" class="field-error" role="alert">
            {nameError}
          </p>
        ) : null}
        <label>
          Date{" "}
          <input
            type="date"
            name="date"
            value={values.date}
            data-default-today={error ? undefined : ""}
            autofocus={field === "date" && !!error}
            required
            autocomplete="off"
            aria-invalid={dateError ? "true" : undefined}
            aria-describedby={dateError ? "date-error" : undefined}
          />
        </label>
        {dateError ? (
          <p id="date-error" class="field-error" role="alert">
            {dateError}
          </p>
        ) : null}
        <ModeChoice />
        <button type="submit">Create event</button>
      </form>
      <script type="module" src={clientScriptUrl("new-event")} />
    </Layout>
  );
}

export function newEventPage(error = "", values = { name: "", date: new Date().toISOString().slice(0, 10) }, status = 200, field: "name" | "date" = "name"): Promise<Response> {
  return renderPage(<NewEventPage error={error} field={field} values={values} />, status);
}

function ModeChoice() {
  return (
    <fieldset class="mode">
      <legend>Who can add photos?</legend>
      <label>
        <input type="radio" name="mode" value="everyone" checked /> Everyone can add photos
        <span class="note">Guests open the link and upload their own.</span>
      </label>
      <label>
        <input type="radio" name="mode" value="just-me" /> Just me
        <span class="note">Only you add photos. Everyone with the link can view, like and comment.</span>
      </label>
    </fieldset>
  );
}

export function NewEventSheet() {
  return (
    <dialog id="new-sheet" class="sheet" aria-labelledby="new-title">
      <form method="post" action="/host">
        <SheetHeader>
          <h2 id="new-title">New event</h2>
        </SheetHeader>
        <p class="new-sheet-hint">You’ll get a link and a QR code to share.</p>
        <label>
          Event name <input type="text" name="name" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" autocomplete="off" value={new Date().toISOString().slice(0, 10)} data-default-today required />
        </label>
        <ModeChoice />
        <button type="submit">Create event</button>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </form>
    </dialog>
  );
}
