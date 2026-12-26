import { capitalised, formatEventDate } from "../../core/html";
import { GUEST_LIMITS, guestRange } from "../plans";
import { Swatches, TextField, counted, savedOn } from "./parts";
import type { SavedTheme, SiteEvent, SiteHostname } from "./site-details";

const MAIN_HOSTNAME = new URL(SITE_ORIGIN).hostname;

type EditableCard = { path: string; given: string; errors: string[] };

export function AddressesCard({ path, hostnames, given, errors }: EditableCard & { hostnames: SiteHostname[] }) {
  return (
    <section class="card" aria-labelledby="addresses">
      <h2 id="addresses" class="section-label">
        Web addresses
      </h2>
      <ul class="rows">
        {hostnames.map((row) => (
          <HostnameItem path={path} row={row} />
        ))}
      </ul>
      <form method="post" action={`${path}/hostnames`}>
        <TextField id="hostname" label="Another address" name="hostname" value={given} errors={errors} placeholder="photos.acme.com" />
        <button type="submit" class="secondary">
          Add address
        </button>
      </form>
      <AddressSteps />
    </section>
  );
}

function HostnameItem({ path, row }: { path: string; row: SiteHostname }) {
  if (row.is_primary === 1) {
    return (
      <li>
        <span class="text">
          {row.hostname}
          <small>Guest links use this address</small>
        </span>
        <span class="tag">Main</span>
      </li>
    );
  }
  return (
    <li>
      <span class="text">{row.hostname}</span>
      <form method="post" action={`${path}/hostnames/primary`}>
        <input type="hidden" name="hostname" value={row.hostname} />
        <button type="submit" class="secondary" aria-label={`Make ${row.hostname} the main address`}>
          Make main
        </button>
      </form>
      <RemoveForm action={`${path}/hostnames/remove`} name="hostname" value={row.hostname} warning="Guest links and printed QR codes with this address stop working." />
    </li>
  );
}

function RemoveForm({ action, name, value, warning }: { action: string; name: string; value: string; warning: string }) {
  return (
    <form method="post" action={action} data-confirm={warning} data-title={`Remove ${value}?`}>
      <input type="hidden" name={name} value={value} />
      <button type="submit" class="danger" aria-label={`Remove ${value}`}>
        Remove
      </button>
    </form>
  );
}

function AddressSteps() {
  return (
    <details>
      <summary>Make an address reach the app</summary>
      <ol>
        <li>
          For a company’s own address, add it in Cloudflare under Custom Hostnames, with HTTP validation. Then ask the company to add this record, with their address in front: <code>CNAME customers.{MAIN_HOSTNAME}</code>
        </li>
        <li>
          For an address that ends in <code>.{MAIN_HOSTNAME}</code>, add one proxied record for it in the zone: <code>AAAA 100::</code>
        </li>
      </ol>
      <p>This page can’t tell whether an address works yet. Open the main one at the top of the page to check.</p>
    </details>
  );
}

export function MembersCard({ path, members, given, errors }: EditableCard & { members: string[] }) {
  return (
    <section class="card" aria-labelledby="members">
      <h2 id="members" class="section-label">
        Members
      </h2>
      <p class="hint">Members sign in on {MAIN_HOSTNAME} and can manage every event of the company.</p>
      <ul class="rows">
        {members.map((email) => (
          <li>
            <span class="text">{email}</span>
            <RemoveForm action={`${path}/members/remove`} name="email" value={email} warning="They lose access to every event of this company, including the ones they made." />
          </li>
        ))}
      </ul>
      <form method="post" action={`${path}/members`}>
        <TextField id="email" label="Email" name="email" type="email" value={given} errors={errors} />
        <button type="submit" class="secondary">
          Add member
        </button>
      </form>
    </section>
  );
}

export function HistoryCard({ path, themes, errors }: { path: string; themes: SavedTheme[]; errors: string[] }) {
  if (themes.length === 0) return null;
  return (
    <section class="card" aria-labelledby="history">
      <h2 id="history" class="section-label">
        Published looks
      </h2>
      {errors.length > 0 ? (
        <p class="field-error" role="alert">
          That look no longer passes the checks. {errors.join(" ")}
        </p>
      ) : null}
      <ul class="rows">
        {themes.map(({ version, theme, created_at }, index) => (
          <li>
            <Swatches theme={theme} />
            <span class="text">
              Version {version}
              <small>{savedOn(created_at)}</small>
            </span>
            {index === 0 ? <span class="tag">Live</span> : <RestoreForm path={path} version={version} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RestoreForm({ path, version }: { path: string; version: number }) {
  return (
    <form method="post" action={`${path}/theme/restore`}>
      <input type="hidden" name="version" value={String(version)} />
      <button type="submit" class="secondary" aria-label={`Restore version ${version}`}>
        Restore
      </button>
    </form>
  );
}

function planName(plan: string): string {
  if (plan === "free") return "Free";
  const limit = Object.entries(GUEST_LIMITS).find(([name]) => name === plan)?.[1];
  return limit ? capitalised(guestRange(limit)) : "Before pricing";
}

export function EventsCard({ events }: { events: SiteEvent[] }) {
  return (
    <section class="card" aria-labelledby="events">
      <h2 id="events" class="section-label">
        Events
      </h2>
      {events.length === 0 ? <p class="hint">None yet. Members choose the company when they create an event.</p> : null}
      <ul class="rows">
        {events.map((event) => (
          <EventItem event={event} />
        ))}
      </ul>
    </section>
  );
}

function EventItem({ event }: { event: SiteEvent }) {
  const isExpired = event.expires_at !== null && event.expires_at <= Date.now();
  return (
    <li>
      <span class="text">
        {event.name}
        <small>
          {formatEventDate(event.event_date)} · {planName(event.plan)} · {counted(event.photos, "photo", "photos")}
        </small>
        <small>Made by {event.host_email}</small>
      </span>
      {isExpired ? <span class="tag">Expired</span> : null}
    </li>
  );
}
