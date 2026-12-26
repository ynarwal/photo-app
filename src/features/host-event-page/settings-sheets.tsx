import type { Child } from "hono/jsx";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import type { HostEventPageParts, HostEventPageSpots } from "../../core/feature";
import { canExtend, hasPaidFeatures } from "../../core/event";
import { formatCount, photoCount } from "../../core/html";
import { CONFIRM_NAME_FIELD } from "../../core/host-pages";

// Everything deleting the event takes with it, held and unapproved photos too.
export type StoredFiles = { photos: number; videos: number };
import { DetailsForm, ExtendForm, PasswordForm, SwitchForm, WelcomeForm, type CoverRow } from "./settings-forms";

function SettingSheet({ id, title, describedBy, children }: { id: string; title: string; describedBy?: string; children: Child }) {
  return (
    <dialog id={id} class="sheet" aria-labelledby={`${id}-title`} aria-describedby={describedBy}>
      <SheetHeader>
        <h2 id={`${id}-title`}>{title}</h2>
      </SheetHeader>
      {children}
    </dialog>
  );
}

function lostFiles({ photos, videos }: StoredFiles): string {
  const videoCount = `${formatCount(videos)} ${videos === 1 ? "video" : "videos"}`;
  return videos === 0 ? photoCount(photos) : `${photoCount(photos)} and ${videoCount}`;
}

export function DeleteEventSheet({ event, stored }: { event: OwnedEvent; stored: StoredFiles }) {
  const hasPaid = event.plan !== "free" && event.plan !== "before_pricing";
  const isEmpty = stored.photos + stored.videos === 0;
  const described = ["delete-event-count", "delete-event-hint", hasPaid ? "delete-event-refund" : ""].filter((id) => id !== "").join(" ");
  return (
    <dialog id="delete-event-sheet" class="sheet" aria-labelledby="delete-event-title" aria-describedby={described}>
      <SheetHeader>
        <h2 id="delete-event-title">Delete this event?</h2>
      </SheetHeader>
      <p id="delete-event-count" class="delete-count">
        {isEmpty ? (
          "No photos have been added yet."
        ) : (
          <>
            <strong>{lostFiles(stored)}</strong> will be deleted for good.
          </>
        )}
      </p>
      <p id="delete-event-hint" class="hint">
        Every photo is deleted for good and the link stops working. This can’t be undone, so download the photos you want to keep first.
      </p>
      {hasPaid ? (
        <p id="delete-event-refund" class="hint">
          What you paid for this event isn’t refunded, and a prepaid or gifted event you used on it isn’t given back.
        </p>
      ) : null}
      <form method="post" action={`/host/events/${event.id}/delete`} class="delete-event">
        <label>
          Type <bdi>{event.name}</bdi> to delete it
          <input type="text" name={CONFIRM_NAME_FIELD} data-event-name={event.name} autocomplete="off" autocapitalize="off" spellcheck={false} required />
        </label>
        <button type="submit" id="delete-event-confirm" class="danger" disabled>
          Delete event and photos
        </button>
      </form>
      <button type="button" class="secondary cancel" autofocus>
        Cancel
      </button>
    </dialog>
  );
}

function justMeNote(event: OwnedEvent): string {
  const actions = ["view", "download", event.likes_enabled === 1 ? "like" : "", event.comments_enabled === 1 ? "comment" : ""].filter((action) => action !== "");
  return `Only you can add photos. Everyone with the link can still ${actions.slice(0, -1).join(", ")} and ${actions[actions.length - 1]}.`;
}

export function DetailsSheet({ event }: { event: OwnedEvent }) {
  return (
    <SettingSheet id="details-sheet" title="Name and date">
      <DetailsForm event={event} />
    </SettingSheet>
  );
}

export function WelcomeSheet({ event, cover }: { event: OwnedEvent; cover: CoverRow }) {
  return (
    <SettingSheet id="welcome-sheet" title="Welcome note">
      <WelcomeForm event={event} cover={cover} />
    </SettingSheet>
  );
}

export function JoinSheet({ event, spots }: { event: OwnedEvent; spots: HostEventPageSpots[] }) {
  return (
    <SettingSheet id="join-sheet" title="Who can join">
      <SwitchForm
        event={event}
        path="invite-only"
        cls="invite-only"
        field="invite_only"
        label="Invite-only"
        checked={event.invite_only === 1}
        note="Only guests you invite by email get in, each through their own link. Anyone who opens the shared link or QR code is asked for their email, and an invited guest gets their link sent again."
      />
      {spots.map((spot) => spot.joinSheetSection)}
      <PasswordForm event={event} />
    </SettingSheet>
  );
}

export function ExtendSheet({ event }: { event: OwnedEvent }) {
  if (!canExtend(event)) return null;
  return (
    <SettingSheet id="extend-sheet" title="Extend this event">
      <ExtendForm event={event} />
    </SettingSheet>
  );
}

export function RevokeSheet({ event }: { event: OwnedEvent }) {
  return (
    <SettingSheet id="revoke-sheet" title="Revoke this link?" describedBy="revoke-hint">
      <p id="revoke-hint" class="hint">
        Printed QR codes and shared links will stop working. Guests will need the new link.
      </p>
      <form method="post" action={`/host/events/${event.id}/revoke`} class="revoke">
        <button type="submit" id="revoke-confirm" class="danger">
          Revoke and make a new link
        </button>
      </form>
      <button type="button" class="secondary cancel" autofocus>
        Cancel
      </button>
    </SettingSheet>
  );
}

type SettingsSheetsProps = { event: OwnedEvent; hasPhotos: boolean; stored: StoredFiles; parts: HostEventPageParts[]; spots: HostEventPageSpots[] };

export function SettingsSheets({ event, hasPhotos, stored, parts, spots }: SettingsSheetsProps) {
  const isEveryoneAdding = event.just_me !== 1;
  const hasHostControls = hasPaidFeatures(event.plan);
  return (
    <div id="settings-sheets">
      <DetailsSheet event={event} />
      <WelcomeSheet event={event} cover={hasPhotos ? "picker" : "no-photos"} />
      {spots.map((spot) => spot.sheetAfterWelcome)}
      {hasHostControls ? <JoinSheet event={event} spots={spots} /> : null}
      {parts.map((part) => part.sheetAfterJoin?.(event))}
      {hasHostControls && isEveryoneAdding ? (
        <SettingSheet id="approval-sheet" title="Approve photos first">
          <SwitchForm
            event={event}
            path="approval"
            cls="approval"
            field="approval"
            label="Approve photos before guests see them"
            checked={event.approval_required === 1}
            note="New photos stay hidden from other guests until you approve them. Whoever uploaded a photo can still see it."
          />
        </SettingSheet>
      ) : null}
      {parts.map((part) => part.sheetBeforeJustMe?.(event))}
      <SettingSheet id="reactions-sheet" title="Likes and comments">
        <SwitchForm
          event={event}
          path="likes"
          cls="likes"
          field="likes"
          label="Likes"
          checked={event.likes_enabled === 1}
          note="Guests can like photos and sort by most liked."
        />
        <SwitchForm
          event={event}
          path="comments"
          cls="comments"
          field="comments"
          label="Comments"
          checked={event.comments_enabled === 1}
          note="Guests can comment on photos. Turning either off hides what’s already there. Nothing is deleted, so it all comes back if you turn it on again."
        />
      </SettingSheet>
      <SettingSheet id="just-me-sheet" title="Just me">
        <SwitchForm
          event={event}
          path="just-me"
          cls="just-me"
          field="just_me"
          label="Just me"
          checked={event.just_me === 1}
          note={justMeNote(event)}
        />
      </SettingSheet>
      <ExtendSheet event={event} />
      <RevokeSheet event={event} />
      <DeleteEventSheet event={event} stored={stored} />
    </div>
  );
}
