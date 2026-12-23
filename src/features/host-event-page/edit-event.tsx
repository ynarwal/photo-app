import type { Child } from "hono/jsx";
import { CHEVRON_ICON, COVER_ICON, FILTER_ICON, PEN_ICON } from "../../icons";
import { raw, styleText } from "../../core/html";
import { clientScriptUrl } from "../../core/client-scripts";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import type { HostEventPageParts, HostEventPageSpots } from "../../core/feature";
import type { OnPart, Setting, SettingSwitch } from "../../core/setting";
import { hasPaidFeatures } from "../../core/event";
import { CoverSheet } from "./cover-sheet";
import { EDIT_EVENT_CSS } from "./edit-styles";
import { eventSettings } from "./settings-list";
import { DeleteEventSheet, DetailsSheet, ExtendSheet, JoinSheet, RevokeSheet, WelcomeSheet } from "./settings-sheets";

const MORE_GROUPS = [
  { group: "join", title: "Who gets in" },
  { group: "guests", title: "What guests see" },
  { group: "event", title: "The event" },
] as const;

function EditPart({ sheet, on, isRound }: { sheet: string; on: OnPart; isRound?: boolean }) {
  return (
    <button type="button" class="edit-only edit-part" data-place="part" data-covers={on.covers} data-outlines={on.outlines} data-round={isRound ? "" : undefined} data-sheet={sheet} aria-label={on.label}>
      <span class="edit-pen">{raw(PEN_ICON)}</span>
    </button>
  );
}

function EditOnPage({ setting }: { setting: Setting }) {
  const { edit, sheet, icon } = setting;
  if (edit.in === "part") return <EditPart sheet={sheet} on={edit} />;
  if (edit.in !== "gap") return null;
  return (
    <button type="button" class="edit-only edit-gap" data-place="gap" data-sheet={sheet}>
      {raw(icon)}
      <span class="edit-words">
        <b>{edit.title}</b>
        <small>{edit.hint}</small>
      </span>
    </button>
  );
}

function UnderHeaderButton({ setting }: { setting: Setting }) {
  const { edit, sheet, icon, isPaidOnly } = setting;
  if (edit.in !== "under-header") return null;
  return (
    <button type="button" data-sheet={sheet}>
      {edit.swatch ?? raw(icon)}
      {edit.label}
      {isPaidOnly ? <span class="plan-stamp">Paid plan</span> : null}
    </button>
  );
}

function SwitchRow({ eventId, option }: { eventId: number; option: SettingSwitch }) {
  const id = `edit-${option.path}`;
  return (
    <form method="post" action={`/host/events/${eventId}/${option.path}`}>
      <label class="edit-row switch-row">
        <span class="about">
          <span class="title" id={`${id}-title`}>
            {option.title}
          </span>
          <span class="hint" id={`${id}-hint`}>
            {option.hint}
          </span>
        </span>
        <input type="checkbox" role="switch" name={option.field} value="1" checked={option.isOn} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`} />
      </label>
    </form>
  );
}

function MoreRow({ eventId, setting }: { eventId: number; setting: Setting }) {
  const { edit, sheet, title, hint, value, id, isPaidOnly, isDestructive, isHidden } = setting;
  if (edit.in !== "more") return null;
  if (edit.switches) return edit.switches.map((option) => <SwitchRow eventId={eventId} option={option} />);
  const classes = ["edit-row", isPaidOnly ? "paid-only" : "", isDestructive ? "destructive" : ""];
  return (
    <button type="button" class={classes.filter(Boolean).join(" ")} data-sheet={sheet} id={id} hidden={isHidden}>
      <span class="about">
        <span class="title">{title}</span>
        <span class="hint">{hint}</span>
      </span>
      {isPaidOnly ? <span class="plan-stamp">Paid plan</span> : <span class="value">{value}</span>}
      {raw(CHEVRON_ICON)}
    </button>
  );
}

function HostPageRow({ eventId }: { eventId: number }) {
  return (
    <a class="edit-row" href={`/host/events/${eventId}`}>
      <span class="about">
        <span class="title">Share, print and stats</span>
        <span class="hint">Your link and QR code, print kit, photo download, stats and plan.</span>
      </span>
      {raw(CHEVRON_ICON)}
    </a>
  );
}

function MoreSheet({ eventId, settings }: { eventId: number; settings: Setting[] }) {
  return (
    <dialog id="edit-more-sheet" class="sheet" aria-labelledby="edit-more-sheet-title">
      <SheetHeader>
        <h2 id="edit-more-sheet-title">More settings</h2>
      </SheetHeader>
      {MORE_GROUPS.map(({ group, title }) => (
        <>
          <h3>{title}</h3>
          <div class="edit-group">
            {group === "event" ? <HostPageRow eventId={eventId} /> : null}
            {settings
              .filter(({ edit }) => edit.in === "more" && edit.group === group)
              .map((setting) => (
                <MoreRow eventId={eventId} setting={setting} />
              ))}
          </div>
        </>
      ))}
    </dialog>
  );
}

// The cover is saved together with the note, so this sends the saved note back with it, not a draft from the note's own sheet.
function CoverForm({ event }: { event: OwnedEvent }) {
  return (
    <form method="post" action={`/host/events/${event.id}/welcome`} class="cover-form" hidden>
      <input type="hidden" name="note" value={event.welcome_note ?? ""} />
      <input type="hidden" name="signature" value={event.welcome_signature ?? ""} />
      <input type="hidden" name="cover" value={event.cover_photo_id ?? ""} />
    </form>
  );
}

// A setting that is a switch in More settings has no sheet to open.
function opensSheet(setting: Setting | null | undefined): boolean {
  return setting != null && !(setting.edit.in === "more" && setting.edit.switches);
}

export type EditEventProps = { event: OwnedEvent; hasPhotos: boolean; url: URL; country: string | undefined; parts: HostEventPageParts[]; spots: HostEventPageSpots[] };

export function EditEvent({ event, hasPhotos, url, country, parts, spots }: EditEventProps) {
  const { look, settings, danger } = eventSettings(event, parts, spots);
  const all = [...settings, ...look, ...danger];
  const css = EDIT_EVENT_CSS + parts.map((part) => part.css ?? "").join("");
  const hasCover = event.cover_photo_id !== null;
  const notes: Child[] = parts.map((part) => part.guestPageNote?.(event));
  return (
    <div id="edit-event">
      <style>{raw(styleText(css))}</style>
      <strong class="edit-only" id="edit-hint" data-place="bar">
        Tap anything outlined
      </strong>
      <button type="button" class="edit-only bar-button" id="edit-done" data-place="bar">
        Done
      </button>
      <div class="edit-only" id="edit-look" data-place="under-header">
        {look.map((setting) => (
          <UnderHeaderButton setting={setting} />
        ))}
        {hasPhotos && !hasCover ? (
          <button type="button" data-sheet="cover-sheet">
            {raw(COVER_ICON)}
            Add a cover
          </button>
        ) : null}
        {notes}
      </div>
      {hasPhotos && hasCover ? <EditPart sheet="cover-sheet" on={{ in: "part", covers: "#top", outlines: "#cover-open", label: "Edit the cover photo" }} isRound /> : null}
      {all.map((setting) => (
        <EditOnPage setting={setting} />
      ))}
      <div class="edit-only" id="edit-bar" data-place="page">
        <button type="button" data-sheet="edit-more-sheet">
          {raw(FILTER_ICON)}
          <span class="edit-words">
            <b>More settings</b>
            <small>Who can join, approving photos, likes</small>
          </span>
        </button>
      </div>
      <MoreSheet eventId={event.id} settings={all} />
      <DetailsSheet event={event} />
      <WelcomeSheet event={event} cover="on-page" />
      {hasPhotos ? (
        <CoverSheet event={event}>
          <CoverForm event={event} />
        </CoverSheet>
      ) : null}
      {hasPaidFeatures(event.plan) ? <JoinSheet event={event} spots={spots} /> : null}
      {spots.map((spot) => (opensSheet(spot.settingAfterWelcome) ? spot.sheetAfterWelcome : null))}
      {parts.map((part) => (opensSheet(part.settingAfterJoin?.(event)) ? part.sheetAfterJoin?.(event) : null))}
      {parts.map((part) => (opensSheet(part.settingBeforeJustMe?.(event)) ? part.sheetBeforeJustMe?.(event) : null))}
      <ExtendSheet event={event} />
      <RevokeSheet event={event} />
      <DeleteEventSheet event={event} />
      {parts.map((part) => part.sheet?.(event, url, country, spots))}
      <script type="module" src={clientScriptUrl("reveal")} />
    </div>
  );
}
