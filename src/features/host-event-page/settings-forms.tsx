import type { OwnedEvent } from "../../core/host-session";
import { PASSWORD_MAX, PASSWORD_MIN, DAY_MS, keptDays } from "../../core/event";
import { areDatesFixed, DATES_FIXED_MESSAGE } from "../../core/event-start";
import { EXTENSION_DAYS } from "../../core/kept-days";
import { formatEventDate, raw } from "../../core/html";
import { SHOW_PASSWORD_BUTTON } from "../../core/show-password";
import { EVENT_NAME_MAX, endDateRange } from "../host-home";

export const WELCOME_NOTE_MAX = 280;
export const WELCOME_SIGNATURE_MAX = 40;
const WELCOME_NOTE_NEAR = 250;

// What the note's form shows for the cover, which is saved with the note. Edit event picks the cover on the page itself.
export type CoverRow = "picker" | "no-photos" | "own-sheet";

function CoverField({ event, row }: { event: OwnedEvent; row: CoverRow }) {
  if (row === "own-sheet") return null;
  if (row === "no-photos") return <p class="note">Upload photos to pick a cover.</p>;
  return (
    <>
      <input type="hidden" name="cover" value={event.cover_photo_id ?? ""} />
      <div class="cover-row">
        {event.cover_photo_id ? (
          <img class="cover-preview" src={`/e/${event.share_token}/photos/${event.cover_photo_id}/thumb`} alt="" />
        ) : (
          <span class="cover-preview" aria-hidden="true"></span>
        )}
        <span>{event.cover_photo_id ? "Cover photo" : "No cover"}</span>
        <button type="button" class="secondary" id="cover-change">
          Change
        </button>
      </div>
    </>
  );
}

export function WelcomeForm({ event, cover }: { event: OwnedEvent; cover: CoverRow }) {
  return (
    <form method="post" action={`/host/events/${event.id}/welcome`} class="welcome-form">
      <label>
        Welcome note{" "}
        <textarea name="note" autocomplete="off" maxlength={WELCOME_NOTE_MAX} rows={3}>
          {event.welcome_note ?? ""}
        </textarea>
      </label>
      <p class="note char-count" data-max={WELCOME_NOTE_MAX} data-near={WELCOME_NOTE_NEAR}>
        {(event.welcome_note ?? "").length} / {WELCOME_NOTE_MAX}
      </p>
      <p class="note">Guests see it at the top of the event page.</p>
      <label>
        Signed{" "}
        <input type="text" name="signature" autocomplete="off" maxlength={WELCOME_SIGNATURE_MAX} value={event.welcome_signature ?? ""} placeholder="Maya & Theo" />
      </label>
      <p class="note">Optional. The note’s label reads “From Maya & Theo” instead of “From the hosts”.</p>
      <CoverField event={event} row={cover} />
      <button type="submit">
        Save note
      </button>
    </form>
  );
}

export function DetailsForm({ event }: { event: OwnedEvent }) {
  const isFixed = areDatesFixed(event);
  const describedBy = isFixed ? "dates-fixed" : undefined;
  return (
    <form method="post" action={`/host/events/${event.id}/details`} class="details">
      <label>
        Event name <input type="text" name="name" autocomplete="off" value={event.name} autocapitalize="words" maxlength={EVENT_NAME_MAX} required />
      </label>
      <label>
        Date <input type="date" name="date" value={event.event_date} autocomplete="off" required readonly={isFixed} aria-describedby={describedBy} />
      </label>
      <label>
        Ends on (optional) <input type="date" name="end_date" value={event.end_date ?? ""} autocomplete="off" readonly={isFixed} aria-describedby={describedBy} {...endDateRange(event.event_date)} />
      </label>
      {isFixed ? <p class="note" id="dates-fixed">{DATES_FIXED_MESSAGE}</p> : null}
      <p class="note">
        Guests, emails and the print kit use the new name.
        {isFixed ? null : ` The expiry date moves with the event’s last day, earlier or later. It is never brought forward to less than ${keptDays(event.plan)} days from today.`}
      </p>
      <button type="submit">Save</button>
    </form>
  );
}

export function SwitchForm({ event, path, cls, field, label, checked, note }: { event: OwnedEvent; path: string; cls: string; field: string; label: string; checked: boolean; note: string }) {
  return (
    <form method="post" action={`/host/events/${event.id}/${path}`} class={cls}>
      <label class="switch-row">
        <span>{label}</span>
        <input type="checkbox" role="switch" name={field} value="1" checked={checked} />
      </label>
      <p class="note">{note}</p>
      <noscript>
        <button type="submit" class="secondary">
          Save
        </button>
      </noscript>
    </form>
  );
}

export function PasswordForm({ event }: { event: OwnedEvent }) {
  const isProtected = event.protected === 1;
  return (
    <form method="post" action={`/host/events/${event.id}/password`} class="protect">
      <label class="switch-row">
        <span>Password protect this event</span>
        <input type="checkbox" role="switch" name="protect" value="1" checked={isProtected} />
      </label>
      <div class="pw" hidden={!isProtected}>
        <div class="password-field">
          <label>
            {isProtected ? "New password" : "Password"}{" "}
            <input type="password" name="password" minlength={PASSWORD_MIN} maxlength={PASSWORD_MAX} autocomplete="new-password" disabled={!isProtected} />
          </label>
          {raw(SHOW_PASSWORD_BUTTON)}
        </div>
        <button type="submit">
          {isProtected ? "Change password" : "Save password"}
        </button>
      </div>
      <p class="note">Guests need the link and the password. We can’t show it again, so note it down. If you forget it, set a new one.</p>
    </form>
  );
}

export function ExtendForm({ event }: { event: OwnedEvent }) {
  const extendedUntil = formatEventDate(new Date(event.expires_at + EXTENSION_DAYS * DAY_MS).toISOString().slice(0, 10));
  return (
    <>
      <p class="note">Moves the expiry to {extendedUntil}. You can only do this once.</p>
      <form method="post" action={`/host/events/${event.id}/extend`} class="extend">
        <button type="submit">
          Extend by {EXTENSION_DAYS} days
        </button>
      </form>
    </>
  );
}
