import type { OwnedEvent } from "../../core/host-session";
import { PASSWORD_MAX, PASSWORD_MIN, EVENT_LIFETIME_MS } from "../../core/event";
import { formatEventDate } from "../../core/html";
import { EVENT_NAME_MAX } from "../../host-new-event";

export const WELCOME_NOTE_MAX = 280;
export const WELCOME_SIGNATURE_MAX = 40;
const WELCOME_NOTE_NEAR = 250;

function CoverPicker({ event, hasPhotos }: { event: OwnedEvent; hasPhotos: boolean }) {
  if (!hasPhotos) return <p class="note">Upload photos to pick a cover.</p>;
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

export function WelcomeForm({ event, hasPhotos }: { event: OwnedEvent; hasPhotos: boolean }) {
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
      <p class="note">Guests see it at the top of the event page. Up to {WELCOME_NOTE_MAX} characters.</p>
      <label>
        Signed{" "}
        <input type="text" name="signature" autocomplete="off" maxlength={WELCOME_SIGNATURE_MAX} value={event.welcome_signature ?? ""} placeholder="Maya & Theo" />
      </label>
      <p class="note">Optional. The note’s label reads “From Maya & Theo” instead of “From the hosts”.</p>
      <CoverPicker event={event} hasPhotos={hasPhotos} />
      <button type="submit">
        Save note
      </button>
    </form>
  );
}

export function DetailsForm({ event }: { event: OwnedEvent }) {
  return (
    <form method="post" action={`/host/events/${event.id}/details`} class="details">
      <label>
        Event name <input type="text" name="name" autocomplete="off" value={event.name} autocapitalize="words" maxlength={EVENT_NAME_MAX} required />
      </label>
      <label>
        Date <input type="date" name="date" value={event.event_date} autocomplete="off" required />
      </label>
      <p class="note">Guests, emails and the print kit use the new name. The expiry date stays the same.</p>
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

export function InviteSection({ event, invited }: { event: OwnedEvent; invited: string[] }) {
  return (
    <>
      <form method="post" action={`/host/events/${event.id}/invites`} class="invite-add">
        <label>
          Invite a guest <input type="email" name="email" autocapitalize="off" required autocomplete="off" />
        </label>
        <button type="submit">
          Send invitation
        </button>
      </form>
      {invited.length ? (
        <ul class="invited">
          {invited.map((email) => (
            <li>
              <span>{email}</span>
              <form method="post" action={`/host/events/${event.id}/invites/remove`}>
                <input type="hidden" name="email" value={email} />
                <button type="submit" class="danger" aria-label={`Remove ${email}`}>
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
    </>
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
        <label>
          {isProtected ? "New password" : "Password"}{" "}
          <input type="password" name="password" minlength={PASSWORD_MIN} maxlength={PASSWORD_MAX} autocomplete="new-password" disabled={!isProtected} />
        </label>
        <button type="submit">
          {isProtected ? "Change password" : "Save password"}
        </button>
      </div>
      <p class="note">Guests need the link and the password. If you forget it, set a new one.</p>
    </form>
  );
}

export function ExtendForm({ event }: { event: OwnedEvent }) {
  const extendedUntil = formatEventDate(new Date(event.expires_at + EVENT_LIFETIME_MS).toISOString().slice(0, 10));
  return (
    <>
      <p class="note">Moves the expiry to {extendedUntil}. You can only do this once.</p>
      <form method="post" action={`/host/events/${event.id}/extend`} class="extend">
        <button type="submit">
          Extend by 90 days
        </button>
      </form>
    </>
  );
}
