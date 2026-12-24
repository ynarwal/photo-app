import type { Child } from "hono/jsx";
import type { OwnedEvent } from "../../core/host-session";
import { hasPaidFeatures } from "../../core/event";
import type { Setting } from "../../core/setting";
import { SettingRow } from "./setting-row";

export const CHECKLIST_ITEMS = [
  { key: "note", label: "Add a welcome note", auto: true, hint: "Ticks itself once you save one" },
  { key: "kit", label: "Print the kit", auto: false, hint: null },
  { key: "invite", label: "Send the invite message", auto: false, hint: null },
  { key: "upload", label: "Try an upload", auto: true, hint: "Ticks itself when the first photo arrives" },
  { key: "slideshow", label: "Test the slideshow on the venue screen", auto: false, hint: null },
] as const;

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
                {item.done ? <span class="visually-hidden">Done</span> : null}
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

export function LookGroup({ settings, notes }: { settings: Setting[]; notes: Child[] }) {
  return (
    <div class="settings-group" id="guest-page">
      <h2 class="section-label">Look</h2>
      <div class="group" id="guest-card">
        {notes}
        {settings.map((setting) => (
          <SettingRow setting={setting} />
        ))}
      </div>
    </div>
  );
}

export function SettingsGroup({ settings }: { settings: Setting[] }) {
  return (
    <div class="settings-group" id="settings">
      <h2 class="section-label">Settings</h2>
      <div class="group" id="settings-card">
        {settings.map((setting) => (
          <SettingRow setting={setting} />
        ))}
      </div>
    </div>
  );
}

export function DangerGroup({ settings }: { settings: Setting[] }) {
  return (
    <div class="settings-group">
      <h2 class="section-label">Danger</h2>
      <div class="group" id="danger-card">
        {settings.map((setting) => (
          <SettingRow setting={setting} />
        ))}
      </div>
    </div>
  );
}
