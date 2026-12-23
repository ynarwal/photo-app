import { SETTING_SHEET_CSS } from "./styles";

// Sent only to a host who opens Edit event, so guests never download it.
export const EDIT_EVENT_CSS = `${SETTING_SHEET_CSS}
body.editing { --outline: 1.5px dashed color-mix(in srgb, var(--fg) 55%, transparent); }
body.event.editing #admin-bar { position: sticky; top: 0; z-index: 4; flex-wrap: nowrap; }
body.editing #admin-bar > :not(.edit-only) { display: none; }
#edit-event input[type="file"] { height: 52px; padding: 5px; background: var(--raised); color: var(--muted); border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); font-size: 14px; }
#edit-event input[type="file"]::file-selector-button { height: 40px; margin: 0 12px 0 0; padding: 0 14px; border: 1px solid var(--hairline); border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); font: 600 14px/1 var(--font); cursor: pointer; }
#edit-hint { color: var(--fg); font: 600 15px/1.3 var(--font); }
body.editing #admin-bar #edit-done { padding: 0 16px; border-color: transparent; background: var(--accent); color: var(--accent-fg); }
body.event.editing :is(#top .actions, #bar, #selectbar, #found, #albums, #digest, #new-photos-spot, #chips, #empty, #empty-mine, #skip-link) { display: none; }
body.event.editing #admin-bar ~ #top { position: relative; top: 0; padding-right: calc(var(--pad) + 32px); }
body.event.editing #toolbar { position: static; }
body.editing main { padding-bottom: calc(110px + env(safe-area-inset-bottom)); }
body.event.editing #roll { display: grid; }
body.event.editing #grid { display: contents; }
body.event.editing #welcome { display: grid !important; position: relative; }
body.editing #welcome-dismiss { visibility: hidden; }
body.editing #challenges { position: relative; margin-top: 6px; }
button.edit-part { position: absolute; z-index: 2; inset: 0 8px; width: auto; min-height: 44px; margin: 0; padding: 0; border: var(--outline); border-radius: var(--radius-control); background: transparent; box-shadow: none; }
button.edit-part[data-round] { border-radius: 50%; }
:is(button.edit-part, button.edit-gap, #edit-look button):active { background: color-mix(in srgb, var(--fg) 8%, transparent); box-shadow: none; transform: none; }
:is(button.edit-part, button.edit-gap, #edit-look button, #edit-bar button, #edit-done):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
#challenges > .edit-part { inset: -4px max(8px, calc((100% - var(--photos)) / 2 - 12px)); }
.edit-pen { position: absolute; right: 8px; bottom: 8px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--fg); color: var(--bg); }
.edit-pen svg { width: 15px; height: 15px; }
[data-outlines] > .edit-pen { right: 6px; top: 3px; bottom: auto; width: 24px; height: 24px; }
[data-outlines] > .edit-pen svg { width: 13px; height: 13px; }
[data-round] > .edit-pen { right: -4px; top: auto; bottom: -4px; width: 20px; height: 20px; }
[data-round] > .edit-pen svg { width: 11px; height: 11px; }
#edit-look { display: flex; flex-wrap: wrap; gap: var(--space-sm); padding: 10px max(var(--space-md), calc((100% - var(--photos)) / 2)) 2px; }
#edit-look:empty { display: none; }
#edit-look button { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-sm); flex: 1 1 140px; width: auto; min-height: 44px; margin: 0; padding: 0 12px; border: var(--outline); border-radius: var(--radius-control); background: transparent; box-shadow: none; color: var(--fg); font: 600 14px/1.2 var(--font); }
#edit-look svg { flex: none; width: 20px; height: 20px; color: var(--muted); }
#edit-look .swatch { width: 18px; height: 18px; }
#edit-look p { flex: 1 0 100%; margin: 0; color: var(--muted); font: 400 14px/1.4 var(--font); }
#edit-look .plan-stamp, .edit-row .plan-stamp { flex: none; display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); }
button.edit-gap { grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; width: calc(100% - 16px); min-height: 60px; margin: 4px 8px 8px; padding: 10px 14px; border: var(--outline); border-radius: var(--radius-control); background: transparent; box-shadow: none; color: var(--fg); text-align: left; }
button.edit-gap svg { flex: none; width: 22px; height: 22px; color: var(--muted); }
.edit-words { display: grid; gap: 2px; min-width: 0; }
.edit-words b { color: var(--fg); font: 600 15px/1.3 var(--font); }
.edit-words small { margin: 0; color: var(--faint); font: 400 13px/1.5 var(--font); opacity: 1; }
@media (min-width: 600px) { #edit-look button { flex: 0 1 220px; } }
@media (min-width: 1232px) { #welcome > .edit-part { inset: 0 -12px; } button.edit-gap { width: calc(100% + 24px); margin-inline: -12px; } }
#edit-bar { position: fixed; z-index: 3; left: 0; right: 0; bottom: 0; padding: 10px var(--space-md) calc(12px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--hairline); }
#edit-bar button { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 28rem; min-height: 56px; margin: 0 auto; padding: 8px var(--space-md); border: 1px solid var(--hairline); border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); text-align: left; }
#edit-bar svg { flex: none; width: 22px; height: 22px; }
#edit-more-sheet h3 { margin: 20px 0 var(--space-sm); color: var(--fg); font: 600 15px/1.3 var(--font); }
#edit-more-sheet .sheet-header + h3 { margin-top: var(--space-xs); }
.edit-group { border-radius: var(--radius-control); background: var(--bg); overflow: hidden; }
#edit-more-sheet .edit-group form { margin: 0; }
.edit-group > * + * { border-top: 1px solid var(--hairline); }
.edit-row, dialog.sheet button.edit-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; margin: 0; padding: 12px 14px; border: 0; border-radius: 0; background: transparent; box-shadow: none; box-sizing: border-box; color: var(--fg); font: 600 15px/1.3 var(--font); text-align: left; text-decoration: none; }
.edit-group > .edit-row:not(:first-child), .edit-group > button.edit-row:not(:first-child) { border-top: 1px solid var(--hairline); }
.edit-row[hidden], dialog.sheet button.edit-row[hidden] { display: none; }
.edit-row .about { flex: 1; min-width: 0; display: grid; gap: 2px; }
.edit-row .title { color: var(--fg); font: 600 15px/1.3 var(--font); }
dialog.sheet .edit-row .hint { color: var(--faint); font: 400 13px/1.5 var(--font); }
.edit-row .value { flex: 0 1 auto; color: var(--faint); font: 400 13px/1.5 var(--font); text-align: right; }
.edit-row svg { flex: none; width: 18px; height: 18px; color: var(--faint); }
.edit-row.destructive .title { color: var(--danger-text); }
.edit-row.paid-only .about { opacity: 0.5; }
dialog.sheet button.edit-row:active, a.edit-row:active { background: var(--line); box-shadow: none; transform: none; }
.edit-row:focus-visible, dialog.sheet button.edit-row:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media (hover: hover) { :is(a, button).edit-row:not(:active):hover { background: color-mix(in srgb, var(--fg) 4%, transparent); } }
`;
