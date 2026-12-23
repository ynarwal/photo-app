import type { Child } from "hono/jsx";
import { CHECK_CIRCLE_ICON, CHEVRON_ICON, COMMENT_ICON, DELETE_ICON, EXTEND_ICON, LOCK_ICON, NOTE_ICON, PERSON_ICON, UNLINK_ICON } from "../../icons";
import { formatEventDate, raw, type SafeHtml } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import type { HostEventPageParts, HostEventPageSpots } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { DetailsForm, ExtendForm, PasswordForm, SwitchForm, WelcomeForm } from "./settings-forms";

export const CHECKLIST_ITEMS = [
  { key: "note", label: "Add a welcome note", auto: true, hint: "Ticks itself once you save one" },
  { key: "kit", label: "Print the kit", auto: false, hint: null },
  { key: "invite", label: "Send the invite message", auto: false, hint: null },
  { key: "upload", label: "Try an upload", auto: true, hint: "Ticks itself when the first photo arrives" },
  { key: "slideshow", label: "Test the slideshow on the venue screen", auto: false, hint: null },
] as const;

const onOff = (isOn: boolean) => (isOn ? "On" : "Off");

function SettingRow({ sheet, icon, title, hint, value, id, destructive }: { sheet: string; icon: SafeHtml; title: string; hint: string; value: Child; id?: string; destructive?: boolean }) {
  return (
    <button type="button" class={destructive ? "secondary setting-row destructive" : "secondary setting-row"} data-sheet={sheet} id={id}>
      {raw(icon)}
      <span class="about"><span class="title">{title}</span><span class="hint">{hint}</span></span>
      <span class="value">{value}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

function SettingSheet({ id, title, children }: { id: string; title: string; children: Child }) {
  return (
    <dialog id={id} class="sheet" aria-labelledby={`${id}-title`}>
      <SheetHeader>
        <h2 id={`${id}-title`}>{title}</h2>
      </SheetHeader>
      {children}
    </dialog>
  );
}

function joinValue(event: OwnedEvent): string {
  if (event.invite_only) return "Invite-only";
  if (event.protected) return "Password";
  return "Link";
}

function likesAndCommentsValue(event: OwnedEvent): string {
  const hasLikes = event.likes_enabled === 1;
  const hasComments = event.comments_enabled === 1;
  if (hasLikes && hasComments) return "On";
  if (hasLikes) return "Likes only";
  return hasComments ? "Comments only" : "Off";
}

function DeleteEventSheet({ event }: { event: OwnedEvent }) {
  const hasPaid = event.plan !== "free" && event.plan !== "before_pricing";
  return (
    <dialog id="delete-event-sheet" class="sheet" aria-labelledby="delete-event-title">
      <SheetHeader>
        <h2 id="delete-event-title">Delete this event?</h2>
      </SheetHeader>
      <p class="hint">Every photo is deleted for good and the link stops working. This can’t be undone, so download the photos you want to keep first.</p>
      {hasPaid ? <p class="hint">What you paid for this event isn’t refunded, and a prepaid or gifted event you used on it isn’t given back.</p> : null}
      <form method="post" action={`/host/events/${event.id}/delete`} class="delete-event">
        <button type="submit" id="delete-event-confirm" class="danger">
          Delete event and photos
        </button>
      </form>
      <button type="button" class="secondary cancel">
        Cancel
      </button>
    </dialog>
  );
}

function justMeNote(event: OwnedEvent): string {
  const actions = ["view", "download", event.likes_enabled === 1 ? "like" : "", event.comments_enabled === 1 ? "comment" : ""].filter((action) => action !== "");
  return `Only you can add photos. Everyone with the link can still ${actions.slice(0, -1).join(", ")} and ${actions[actions.length - 1]}.`;
}

export function Checklist({ event, hasPhotos }: { event: OwnedEvent; hasPhotos: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const isBeforeEvent = event.event_date >= today;
  const ticked = event.checklist_done.split(",");
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  const available = CHECKLIST_ITEMS.filter((item) => item.key !== "slideshow" || hasPaidFeatures(event.plan));
  const items = available.map((item) => {
    const isAutoDone = item.key === "note" ? hasNote : item.key === "upload" ? hasPhotos : false;
    return { ...item, done: isAutoDone || ticked.includes(item.key) };
  });
  const isAllDone = items.every((item) => item.done);
  if (!isBeforeEvent || isAllDone) return null;
  return (
    <div class="settings-group" id="checklist">
      <h2 class="section-label">Before the day</h2>
      <div class="group">
        {items.map((item) => {
          const tick = (
            <span class={item.done ? "tick done" : "tick"} aria-hidden="true">
              {item.done ? "✓" : ""}
            </span>
          );
          const showsHint = item.hint !== null && !item.done;
          const title = (
            <span class="title">
              {item.label}
              {showsHint && <span class="hint">{item.hint}</span>}
            </span>
          );
          const opensWelcomeSheet = item.key === "note" && !item.done;
          if (opensWelcomeSheet) {
            return (
              <div class="check-row" data-item={item.key} data-done="0">
                <button type="button" data-sheet="welcome-sheet">
                  {tick}
                  {title}
                </button>
              </div>
            );
          }
          if (item.auto) {
            return (
              <div class="check-row" data-item={item.key} data-done={item.done ? "1" : "0"}>
                {tick}
                {title}
              </div>
            );
          }
          return (
            <form method="post" action={`/host/events/${event.id}/checklist`} class="check-row" data-item={item.key} data-done={item.done ? "1" : "0"}>
              <input type="hidden" name="item" value={item.key} />
              <input type="hidden" name="done" value={item.done ? "0" : "1"} />
              <button type="submit" aria-pressed={item.done ? "true" : "false"}>
                {tick}
                {title}
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}

export function GuestPageGroup({ event, parts, spots }: { event: OwnedEvent; parts: HostEventPageParts[]; spots: HostEventPageSpots[] }) {
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  return (
    <div class="settings-group" id="guest-page">
      <h2 class="section-label">Look</h2>
      <div class="group" id="guest-card">
        {parts.map((part) => part.guestPageSetting?.(event))}
        <SettingRow sheet="welcome-sheet" icon={NOTE_ICON} title="Welcome note" hint="Your message and cover photo at the top of the guest page." value={hasNote ? "Added" : "None"} />
        {spots.map((spot) => spot.settingAfterWelcome)}
      </div>
    </div>
  );
}

export function DangerGroup() {
  return (
    <div class="settings-group">
      <h2 class="section-label">Danger</h2>
      <div class="group" id="danger-card">
        <SettingRow sheet="revoke-sheet" icon={UNLINK_ICON} title="Revoke link" hint="Stop the current link and QR code working, and get new ones." value="" destructive />
        <SettingRow sheet="delete-event-sheet" icon={DELETE_ICON} title="Delete event" hint="Delete every photo for good." value="" destructive />
      </div>
    </div>
  );
}

export function SettingsGroup({ event, parts }: { event: OwnedEvent; parts: HostEventPageParts[] }) {
  const isEveryoneAdding = event.just_me !== 1;
  const hasHostControls = hasPaidFeatures(event.plan);
  return (
    <div class="settings-group" id="settings">
      <h2 class="section-label">Settings</h2>
      <div class="group" id="settings-card">
        <SettingRow sheet="details-sheet" icon={EXTEND_ICON} title="Name and date" hint="Shown at the top of the guest page." value={formatEventDate(event.event_date)} />
        {event.extended ? null : <SettingRow sheet="extend-sheet" icon={EXTEND_ICON} title="Extend by 90 days" hint="Keep the photos online for longer." value="Once" />}
        {hasHostControls ? <SettingRow sheet="join-sheet" icon={LOCK_ICON} title="Who can join" hint="Let in anyone with the link, or ask for a password or an invite." value={joinValue(event)} /> : null}
        {parts.map((part) => part.settingAfterJoin?.(event))}
        {hasHostControls && isEveryoneAdding ? <SettingRow sheet="approval-sheet" icon={CHECK_CIRCLE_ICON} title="Approve photos first" hint="Hide new photos from other guests until you approve them." value={onOff(event.approval_required === 1)} /> : null}
        {hasHostControls ? null : (
          <button type="button" class="secondary setting-row paid-only" data-sheet="upgrade-sheet" id="paid-host-controls">
            {raw(LOCK_ICON)}
            <span class="about"><span class="title">Approval, password, invite-only and reveal</span><span class="hint">Choose who gets in and what they see.</span></span>
            <span class="plan-stamp">Paid plan</span>
            {raw(CHEVRON_ICON)}
          </button>
        )}
        {parts.map((part) => part.settingBeforeJustMe?.(event))}
        <SettingRow sheet="reactions-sheet" icon={COMMENT_ICON} title="Likes and comments" hint="Let guests like photos and comment on them." value={likesAndCommentsValue(event)} />
        <SettingRow sheet="just-me-sheet" icon={PERSON_ICON} title="Just me" hint="Stop guests adding photos. They can still see and download them." value={onOff(event.just_me === 1)} />
      </div>
    </div>
  );
}

export function SettingsSheets({ event, hasPhotos, parts, spots }: { event: OwnedEvent; hasPhotos: boolean; parts: HostEventPageParts[]; spots: HostEventPageSpots[] }) {
  const isEveryoneAdding = event.just_me !== 1;
  const hasHostControls = hasPaidFeatures(event.plan);
  return (
    <div id="settings-sheets">
      <SettingSheet id="details-sheet" title="Name and date">
        <DetailsForm event={event} />
      </SettingSheet>
      <SettingSheet id="welcome-sheet" title="Welcome note">
        <WelcomeForm event={event} hasPhotos={hasPhotos} />
      </SettingSheet>
      {spots.map((spot) => spot.sheetAfterWelcome)}
      {hasHostControls ? (
        <SettingSheet id="join-sheet" title="Who can join">
          <SwitchForm
            event={event}
            path="invite-only"
            cls="invite-only"
            field="invite_only"
            label="Invite-only"
            checked={event.invite_only === 1}
            note="Only guests you invite by email get in, each through their own link. The shared link and QR code stop working."
          />
          {spots.map((spot) => spot.joinSheetSection)}
          <PasswordForm event={event} />
        </SettingSheet>
      ) : null}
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
      {event.extended ? null : (
        <SettingSheet id="extend-sheet" title="Extend this event">
          <ExtendForm event={event} />
        </SettingSheet>
      )}
      <dialog id="revoke-sheet" class="sheet" aria-labelledby="revoke-title">
        <SheetHeader>
          <h2 id="revoke-title">Revoke this link?</h2>
        </SheetHeader>
        <p class="hint">Printed QR codes and shared links will stop working. Guests will need the new link.</p>
        <form method="post" action={`/host/events/${event.id}/revoke`} class="revoke">
          <button type="submit" id="revoke-confirm" class="danger">
            Revoke and make a new link
          </button>
        </form>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </dialog>
      <DeleteEventSheet event={event} />
    </div>
  );
}
