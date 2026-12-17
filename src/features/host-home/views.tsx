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
a.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 12px; background: var(--raised); border-radius: 16px; box-shadow: inset 0 0 0 1px var(--hairline); color: var(--fg); text-decoration: none; }
a.row .cover { flex: none; width: 48px; height: 48px; border-radius: 12px; object-fit: cover; background: var(--surface-2); display: flex; align-items: center; justify-content: center; font: 600 20px/1 var(--font); color: var(--print-white); }
a.row .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
a.row strong { color: var(--fg); font: 600 15px/1.3 var(--font); letter-spacing: -0.006em; }
a.row small { color: var(--faint); font: 400 13px/1.45 var(--font); }
a.row .chev { flex: none; color: var(--faint); }
a.row:has(.stamp) strong { color: var(--faint); }
body.host .events { display: flex; flex-direction: column; gap: 8px; }
body.host a.row .stamp { align-self: flex-start; display: inline-flex; align-items: center; height: 22px; margin-top: 4px; padding: 0 8px; border-radius: 6px; background: var(--surface-2); color: var(--muted); font: 550 12px/1 var(--font); letter-spacing: normal; text-transform: none; }
body.host a.row .waiting { align-self: flex-start; display: inline-flex; align-items: center; height: 22px; margin-top: 4px; padding: 0 8px; border-radius: 6px; background: var(--surface-2); color: var(--muted); font: 550 12px/1 var(--font); letter-spacing: normal; text-transform: none; }
`;

const HOST_HOME_CSS = `
body.host a.fab { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: var(--accent-fg); box-shadow: var(--shadow-2); z-index: 2; }
a.fab svg { width: 24px; height: 24px; }
a.fab:focus-visible, a.new-event:focus-visible, .empty-state a.start:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
a.new-event { display: none; }
.empty-state { margin: 48px 0 var(--space-xl); text-align: center; }
.empty-state h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.2 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
.empty-state ol { display: inline-block; margin: 0 0 var(--space-lg); padding-left: var(--space-lg); text-align: left; color: var(--muted); font: 400 15px/1.5 var(--font); letter-spacing: -0.006em; }
.empty-state a.start { display: flex; align-items: center; justify-content: center; min-height: 52px; padding: 0 var(--space-lg); border-radius: 14px; background: var(--accent); color: var(--accent-fg); font: 600 17px/1.2 var(--font); text-decoration: none; }
.who { margin: 0 0 var(--space-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--faint); font: 400 13px/1.45 var(--font); }
.appbar form.account { display: flex; align-items: center; gap: var(--space-sm); grid-column: 3; }
#new-sheet .new-sheet-hint { margin: 0 0 var(--space-sm); color: var(--muted); font: 400 13px/1.45 var(--font); }
.event-group { margin: 0 0 var(--space-lg); }
body.host .row-wrap { position: relative; }
body.host .has-copy a.row { padding-right: 96px; }
body.host .copy-row { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); width: auto; min-width: 44px; min-height: 44px; margin: 0; padding: 0 12px; border: 1px solid var(--hairline); border-radius: 10px; background: var(--surface-2); color: var(--fg); font: 550 14px/1.2 var(--font); }
@media (min-width: 900px) {
  body.host { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  body.host .events { display: grid; grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: var(--space-md); }
  body.host a.row { flex-direction: column; align-items: stretch; gap: 0; padding: 0; overflow: hidden; }
  body.host a.row .cover { width: 100%; height: auto; aspect-ratio: 16 / 9; border-radius: 0; font-size: 48px; }
  body.host a.row .text { padding: var(--space-md); }
  body.host a.row .chev { display: none; }
  body.host .has-copy a.row { padding-right: 0; }
  body.host .copy-row { right: var(--space-sm); top: var(--space-sm); transform: none; }
  body.host a.fab { display: none; }
  body.host a.new-event { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 18px; margin-bottom: var(--space-md); border-radius: var(--radius-pill); background: var(--accent); color: var(--accent-fg); font: 550 15px/1.2 var(--font); text-decoration: none; }
}
`;

const NEW_EVENT_CSS = `
form.card button[type="submit"] { width: 100%; min-height: 52px; margin-top: var(--space-md); border-radius: 14px; font: 600 17px/1.2 var(--font); }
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
    <Layout title="New event" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={NEW_EVENT_CSS} bodyClass="host">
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
