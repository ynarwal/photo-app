import type { Child } from "hono/jsx";
import { CHECK_CIRCLE_ICON, CHEVRON_ICON, CLOCK_ICON, EXTEND_ICON, FACE_ICON, LOCK_ICON, NOTE_ICON, PALETTE_ICON, PERSON_ICON, TARGET_ICON, UNLINK_ICON } from "../../icons";
import { formatEventDate, raw, type SafeHtml } from "../../core/html";
import { SheetHeader, WRAPPERS, parseWrapper } from "../../core/layout";
import { ChallengeSection } from "../challenges";
import { RevealForm, RevealTime } from "../../reveal";
import { parseReveal } from "../../core/reveal";
import type { OwnedEvent } from "../../core/host-session";
import { hasPaidFeatures } from "../../plans";
import { DetailsForm, ExtendForm, InviteSection, PasswordForm, SwitchForm, WelcomeForm } from "./settings-forms";

export const CHECKLIST_ITEMS = [
  { key: "note", label: "Add a welcome note", auto: true },
  { key: "kit", label: "Print the kit", auto: false },
  { key: "invite", label: "Send the invite message", auto: false },
  { key: "upload", label: "Try an upload", auto: true },
  { key: "slideshow", label: "Test the slideshow on the venue screen", auto: false },
] as const;

type HostChallenge = { id: number; name: string };

const onOff = (isOn: boolean) => (isOn ? "On" : "Off");

function SettingRow({ sheet, icon, title, value, id, destructive }: { sheet: string; icon: SafeHtml; title: string; value: Child; id?: string; destructive?: boolean }) {
  return (
    <button type="button" class={destructive ? "secondary setting-row destructive" : "secondary setting-row"} data-sheet={sheet} id={id}>
      {raw(icon)}
      <span class="title">{title}</span>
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

function revealValue(event: OwnedEvent): Child {
  const reveal = parseReveal(event);
  if (reveal.mode === "now") return "Right away";
  if (reveal.mode === "never") return "Only me";
  return <RevealTime at={reveal.at} />;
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
          if (item.auto) {
            return (
              <div class="check-row" data-item={item.key} data-done={item.done ? "1" : "0"}>
                {tick}
                <span class="title">{item.label}</span>
              </div>
            );
          }
          return (
            <form method="post" action={`/host/events/${event.id}/checklist`} class="check-row" data-item={item.key} data-done={item.done ? "1" : "0"}>
              <input type="hidden" name="item" value={item.key} />
              <input type="hidden" name="done" value={item.done ? "0" : "1"} />
              <button type="submit" aria-pressed={item.done ? "true" : "false"}>
                {tick}
                <span class="title">{item.label}</span>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}

export function GuestPageGroup({ event, challenges }: { event: OwnedEvent; challenges: HostChallenge[] }) {
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  return (
    <div class="settings-group">
      <h2 class="section-label">Guest page</h2>
      <div class="group" id="guest-card">
        <SettingRow sheet="wrapper-sheet" id="wrapper-change" icon={PALETTE_ICON} title="Colour" value={<span id="wrapper-name">{WRAPPERS[parseWrapper(event.wrapper)].label}</span>} />
        <SettingRow sheet="welcome-sheet" icon={NOTE_ICON} title="Welcome note" value={hasNote ? "Added" : "None"} />
        {event.just_me === 1 ? null : <SettingRow sheet="challenges-sheet" icon={TARGET_ICON} title="Photo challenges" value={challenges.length ? String(challenges.length) : "None"} />}
      </div>
    </div>
  );
}

export function DangerGroup({ event }: { event: OwnedEvent }) {
  return (
    <div class="settings-group">
      <h2 class="section-label">Danger</h2>
      <div class="group" id="danger-card">
        {event.extended ? null : <SettingRow sheet="extend-sheet" icon={EXTEND_ICON} title="Extend by 90 days" value="Once" />}
        <SettingRow sheet="revoke-sheet" icon={UNLINK_ICON} title="Revoke link" value="" destructive />
      </div>
    </div>
  );
}

export function SettingsGroup({ event }: { event: OwnedEvent }) {
  const isEveryoneAdding = event.just_me !== 1;
  const hasHostControls = hasPaidFeatures(event.plan);
  return (
    <div class="settings-group">
      <h2 class="section-label">Settings</h2>
      <div class="group" id="settings-card">
        <SettingRow sheet="details-sheet" icon={EXTEND_ICON} title="Name and date" value={formatEventDate(event.event_date)} />
        {hasHostControls ? <SettingRow sheet="join-sheet" icon={LOCK_ICON} title="Who can join" value={joinValue(event)} /> : null}
        {hasHostControls ? <SettingRow sheet="reveal-sheet" icon={CLOCK_ICON} title="When guests see photos" value={revealValue(event)} /> : null}
        {hasHostControls && isEveryoneAdding ? <SettingRow sheet="approval-sheet" icon={CHECK_CIRCLE_ICON} title="Approve photos first" value={onOff(event.approval_required === 1)} /> : null}
        {hasHostControls ? null : (
          <div class="setting-row paid-only" id="paid-host-controls">
            {raw(LOCK_ICON)}
            <span class="title">Approval, password, invite-only and reveal</span>
            <span class="plan-stamp">Paid plan</span>
          </div>
        )}
        {isEveryoneAdding ? <SettingRow sheet="faces-sheet" icon={FACE_ICON} title="Let guests find photos they’re in" value={onOff(event.faces_enabled === 1)} /> : null}
        <SettingRow sheet="just-me-sheet" icon={PERSON_ICON} title="Just me" value={onOff(event.just_me === 1)} />
      </div>
    </div>
  );
}

export function SettingsSheets({ event, invited, hasPhotos, challenges }: { event: OwnedEvent; invited: string[]; hasPhotos: boolean; challenges: HostChallenge[] }) {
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
      {isEveryoneAdding ? (
        <SettingSheet id="challenges-sheet" title="Photo challenges">
          <ChallengeSection eventId={event.id} challenges={challenges} />
        </SettingSheet>
      ) : null}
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
          {event.invite_only ? <InviteSection event={event} invited={invited} /> : null}
          <PasswordForm event={event} />
        </SettingSheet>
      ) : null}
      {hasHostControls ? (
        <SettingSheet id="reveal-sheet" title="When guests see photos">
          <RevealForm eventId={event.id} columns={event} />
        </SettingSheet>
      ) : null}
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
      {isEveryoneAdding ? (
        <SettingSheet id="faces-sheet" title="Let guests find photos they’re in">
          <SwitchForm
            event={event}
            path="faces"
            cls="faces"
            field="faces"
            label="Let guests find photos they’re in"
            checked={event.faces_enabled === 1}
            note="Guests can choose to find photos of themselves. Nobody is matched unless they turn it on."
          />
        </SettingSheet>
      ) : null}
      <SettingSheet id="just-me-sheet" title="Just me">
        <SwitchForm
          event={event}
          path="just-me"
          cls="just-me"
          field="just_me"
          label="Just me"
          checked={event.just_me === 1}
          note="Only you can add photos. Everyone with the link can still view, download, like and comment."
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
    </div>
  );
}
