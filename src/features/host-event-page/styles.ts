export const HOST_EVENT_STYLESHEET_CSS = `
section.event { border-top: 1px solid var(--line); }
.appbar + main > section.event { border-top: 0; }
.switch-row.saving::before { content: ""; order: 1; margin-left: auto; width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 0.7s linear infinite; }
.switch-row.saving input[role="switch"] { order: 2; opacity: 0.6; cursor: default; }
@media (prefers-reduced-motion: reduce) { .switch-row.saving::before { animation-duration: 2s; } }
.settings-group .setting-row:active { background: var(--line); }
body.host section.event { border-top: 0; }
body.host a.pill { color: var(--accent-fg); }
`;

// For the sheets the settings open, on the host's pages and in Edit event. `:where` keeps them off the rest of the event page without adding weight.
export const SETTING_SHEET_CSS = `
:where(body.host, #edit-event) .paid-only .plan-stamp { flex: none; display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border: 0; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); letter-spacing: normal; text-transform: none; }
:where(body.host, #edit-event) .note { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
:where(body.host, #edit-event) dialog.sheet .switch-row { min-height: 44px; margin: 0; font: 600 15px/1.4 var(--font); }
:where(body.host, #edit-event) dialog.sheet form + form, :where(body.host, #edit-event) dialog.sheet form + .cancel, :where(body.host, #edit-event) dialog.sheet .hint + form { margin-top: var(--space-md); }
:where(body.host, #edit-event) dialog.sheet form.invite-only + form { margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--hairline); }
:where(body.host, #edit-event) dialog.sheet form.protect { margin-top: 20px; padding-top: var(--space-md); border-top: 1px solid var(--hairline); }
:where(body.host, #edit-event) dialog.sheet form.protect > .note { margin-top: var(--space-sm); }
:where(body.host, #edit-event) .cover-row { display: flex; align-items: center; gap: 12px; margin: var(--space-md) 0 var(--space-sm); font: 600 15px/1.4 var(--font); }
:where(body.host, #edit-event) .cover-row > span:not(.cover-preview) { flex: 1; }
:where(body.host, #edit-event) dialog.sheet .cover-row button { width: auto; min-height: 44px; margin: 0; font-size: 14px; }
:where(body.host, #edit-event) .cover-preview { flex: none; width: 56px; height: 56px; border-radius: var(--radius-button); object-fit: cover; background: var(--line); }
:where(body.host, #edit-event) #cover-sheet .cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; max-height: 55vh; overflow-y: auto; margin-top: var(--space-sm); }
:where(body.host, #edit-event) dialog.sheet button.tile { position: relative; margin: 0; padding: 0; min-height: 0; aspect-ratio: 1; border: 0; border-radius: 0; background: var(--line); overflow: hidden; }
:where(body.host, #edit-event) dialog.sheet button.tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
:where(body.host, #edit-event) dialog.sheet button.tile[aria-current="true"] { outline: 3px solid var(--accent); outline-offset: -3px; }
:where(body.host, #edit-event) #cover-sheet button.tile:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
:where(body.host, #edit-event) #cover-sheet button.tile:focus-visible::after { content: ""; position: absolute; inset: 2px; border: 2px solid var(--bg); pointer-events: none; }
:where(body.host, #edit-event) textarea { display: block; width: 100%; margin-top: 4px; padding: 8px 12px; font: inherit; font-size: 16px; box-sizing: border-box; background: var(--raised); color: var(--fg); border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); }
:where(body.host, #edit-event) textarea:focus { outline: none; border-color: var(--accent); background: var(--raised); box-shadow: 0 0 0 4px color-mix(in srgb, var(--fg) 10%, transparent); }
:where(body.host, #edit-event) .welcome-form textarea { min-height: 52px; margin-top: 8px; padding: 14px 16px; font-weight: 400; }
:where(body.host, #edit-event) .welcome-form .note { margin-top: 0; }
:where(body.host, #edit-event) .welcome-form .note.char-count { margin: 4px 0 0; text-align: right; color: var(--faint); font: 500 13px/1.5 var(--mono); font-variant-numeric: tabular-nums; }
:where(body.host, #edit-event) .welcome-form .char-count.near-limit { color: var(--danger-text); }
`;

export const HOST_EVENT_CSS = `
#toast { bottom: calc(var(--space-md) + env(safe-area-inset-bottom)); }
html { scroll-padding-top: calc(72px + env(safe-area-inset-top)); }
#section-nav { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); margin: 0 0 var(--space-sm); padding: calc(6px + env(safe-area-inset-top)) 0 6px; background: var(--bg); }
#section-nav .tabs { display: flex; min-width: 0; overflow-x: auto; scrollbar-width: none; }
#section-nav .tabs::-webkit-scrollbar { display: none; }
#section-nav .tabs a { flex: none; display: inline-flex; align-items: center; text-decoration: none; }
@media (max-width: 599px) { #section-nav .tabs a { padding-inline: 10px; } }
#section-nav a.pill { flex: none; display: inline-flex; align-items: center; width: auto; min-height: 44px; margin: 0; padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); font: 600 15px/1 var(--font); text-decoration: none; white-space: nowrap; }
#section-nav a.pill:active { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
@media (hover: hover) { #section-nav a.pill:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); } }
@media (max-width: 599px) { #section-nav a.pill { padding: 0 14px; font-size: 14px; } }
.qr { display: flex; justify-content: center; margin: 8px 0; }
.qr .tile { background: #fff; border-radius: var(--radius-control); padding: 6px; width: 100%; max-width: 232px; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: auto; }
.hour-axis { display: flex; justify-content: space-between; margin-top: var(--space-xs); color: var(--faint); font: 500 11px/1.4 var(--mono); font-variant-numeric: tabular-nums; }
.hour-axis span { flex: none; white-space: nowrap; }
/* An hour between two others drops to a second line, out of sight, when large text leaves it no room. */
.hour-axis span:nth-child(even) { flex: 1 1 0; min-width: 0; overflow: hidden; contain: size; text-align: center; white-space: normal; overflow-wrap: normal; }
.hour-axis span:nth-child(even)::before { content: ""; display: inline-block; width: 1px; }
#checklist, body.host .card, body.host .sharecard, body.host .card.stats { margin: 0 0 var(--space-md); padding: 20px; border: 0; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
body.host .sharecard > .section-label, body.host .card > .section-label { margin: 0 0 var(--space-md); }
#not-started .lead { margin: 0; color: var(--fg); font: 600 15px/1.4 var(--font); }
#not-started .note { margin: var(--space-xs) 0 0; padding: 0; color: var(--muted); }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 0; margin: -8px -20px var(--space-md); overflow: hidden; }
.tiles .tile { display: flex; flex-direction: column; gap: 6px; margin: -1px 0 0 -1px; padding: 16px 12px 16px 20px; border: 0; border-left: 1px solid var(--hairline); border-top: 1px solid var(--hairline); }
.tile-number { font: 500 24px/1 var(--mono); letter-spacing: normal; font-variant-numeric: tabular-nums; color: var(--fg); }
.tile-label { color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; text-transform: none; }
.tile-hint { color: var(--faint); font: 400 12px/1.45 var(--font); text-wrap: pretty; }
@media (min-width: 600px) {
  .tiles { grid-template-columns: repeat(4, 1fr); }
  .tile-number { font-size: 30px; }
  .tiles .tile:nth-child(n + 5) { grid-column: span 2; }
}
#stats > .note { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); }
#stats > #hour-readout { margin: var(--space-sm) 0 0; color: var(--faint); font: 400 13px/1.5 var(--font); font-variant-numeric: tabular-nums; }
#stats ol.top { margin: 0 0 20px; padding-left: 20px; color: var(--fg); font: 400 15px/1.6 var(--font); }
#stats ol.top .count { color: var(--muted); font: 500 13px/1.6 var(--mono); font-variant-numeric: tabular-nums; }
#stats svg.hours { color: var(--dim); }
.hours .fill.now { fill: var(--live); }
.chart { position: relative; }
.chart-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; text-align: center; color: var(--muted); pointer-events: none; }
.hours .bar:hover, .hours .bar:focus { fill: var(--line); outline: none; }
#stats svg.hours { overflow: visible; }
.hours .bar:focus-visible { fill: transparent; stroke: var(--fg); stroke-width: 2px; vector-effect: non-scaling-stroke; }
.share-buttons svg { flex: none; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.event-header { margin: 0 0 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.event-header .extend-soon { order: 1; flex: none; width: auto; min-height: 44px; margin: 0; padding: 0 14px; border: 1px solid var(--hairline); border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); font: 600 14px/1 var(--font); }
.event-header .extend-soon:active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none; }
.event-header .guest-count { flex: 1; white-space: nowrap; color: var(--muted); font: 400 13px/1.5 var(--font); font-variant-numeric: tabular-nums; }
#cover-slot { grid-row: 2; grid-column: 1 / -1; justify-self: start; margin: var(--space-lg) 0 var(--space-sm); }
body.host .appbar:has(#cover-change-hero) h1 { padding-left: 52px; }
#cover-change-hero { position: relative; display: grid; grid-template: 100% / 100%; place-items: center; width: 40px; height: 40px; min-height: 0; margin: 0; padding: 0; border-radius: 50%; background: var(--surface-2); color: var(--fg); }
#cover-change-hero::after { content: ""; position: absolute; inset: -4px; }
#cover-change-hero img { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
#cover-change-hero svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
#cover-change-hero.no-cover { border: 1.5px dashed var(--faint); background: transparent; }
#cover-change-hero.no-cover:active, #cover-change-hero:active .badge { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); color: var(--fg); }
#cover-change-hero:active img { opacity: 0.8; }
@media (hover: hover) { #cover-change-hero.no-cover:hover { background: var(--surface-2); } }
#cover-change-hero .badge { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--fg); color: var(--bg); }
#cover-change-hero .badge svg { width: 11px; height: 11px; }
.appbar .counter { grid-row: 3; grid-column: 1; margin-right: 6px; color: var(--muted); font: 500 13px/1.45 var(--mono); font-variant-numeric: tabular-nums; }
.appbar .counter .count-word { margin-left: var(--space-sm); }
.appbar .dateline { grid-row: 3; grid-column: 2 / -1; margin: 0; color: var(--muted); font: 400 13px/1.45 var(--font); }
.appbar .last-photo { grid-row: 4; grid-column: 1 / -1; margin: 0; color: var(--muted); font: 400 13px/1.45 var(--font); }
.sharecard .group { margin: 0; border: 0; border-radius: 0; background: transparent; }
.share-buttons { display: flex; gap: var(--space-sm); margin: 0 0 var(--space-md); }
.share-buttons button[hidden] { display: none; }
body.host .share-buttons button.icon { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-sm); min-height: 44px; margin: 0; padding: 0 12px; border: 1px solid var(--hairline); border-radius: var(--radius-button); white-space: nowrap; }
@media (min-width: 600px) { body.host .share-buttons button.icon { flex: none; padding: 0 18px; } }
body.host .share-buttons button.share { background: var(--raised); color: var(--fg); }
.share-buttons button.icon:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.sharecard .group > .note, .sharecard .note { margin: 0; padding: 4px 0 8px; color: var(--faint); font: 400 13px/1.5 var(--font); }
.sharecard form { margin: 0; }
.slideshow-device { display: flex; align-items: center; gap: 16px; padding: 20px 0 0; border-top: 1px solid var(--hairline); }
.slideshow-device .slideshow-qr { flex: none; width: 96px; height: 96px; background: #fff; border-radius: var(--radius-control); padding: 4px; box-sizing: border-box; line-height: 0; }
.slideshow-device .slideshow-qr svg { width: 100%; height: 100%; }
.slideshow-device .slideshow-text { color: var(--muted); font: 400 13px/1.5 var(--font); margin: 0; overflow-wrap: anywhere; }
.slideshow-device .slideshow-url { display: block; color: var(--fg); font: 500 13px/1.5 var(--mono); }
#slideshow-note .note { margin: 16px 0 0; color: var(--fg); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
.settings-group { margin: var(--space-xl) 0 0; }
.settings-group:not(#checklist) > .section-label { margin: 0 0 12px; color: var(--fg); font: 600 15px/1.3 var(--font); }
section.event > .settings-group:first-child { margin-top: 0; }
.settings-group .group { margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); overflow: hidden; }
.check-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; margin: 0; padding: 0; border-top: 1px solid var(--hairline); box-sizing: border-box; color: var(--fg); font: 600 14px/1.3 var(--font); }
#checklist .group { border-radius: 0; background: transparent; box-shadow: none; overflow: visible; }
#checklist { padding-bottom: 8px; }
.check-row .title { padding: 6px 0; }
.check-row .hint { display: block; color: var(--faint); font: 400 13px/1.5 var(--font); }
#checklist .all-done { margin: 0; padding: 14px 0; color: var(--muted); font: 600 14px/1.3 var(--font); }
.check-row:first-child { border-top: 0; }
.check-row .visually-hidden { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.check-row button:active { transform: none; }
.check-row :is(a, button) { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--fg); font: inherit; text-align: left; text-decoration: none; -webkit-tap-highlight-color: transparent; }
.check-row button.mark { position: relative; flex: none; width: 32px; margin: 0 -12px 0 0; }
.check-row button.mark::before { content: ""; position: absolute; inset: 0 0 0 -12px; }
.check-row button.mark:focus-visible { outline: none; }
.check-row button.mark:focus-visible .tick { outline: 2px solid var(--fg); outline-offset: 3px; }
.check-row :is(a, button) .title { flex: 1; min-width: 0; }
.check-row .chevron { flex: none; width: 18px; height: 18px; color: var(--faint); }
.check-row .tick { flex: none; display: grid; place-items: center; width: 20px; height: 20px; border: 1.5px solid var(--dim); border-radius: 50%; box-sizing: border-box; font: 700 12px/1 var(--font); }
.check-row .tick.done { background: var(--fg); border-color: var(--fg); color: var(--bg); }
.check-row[data-done="1"] .title { color: var(--muted); }
.settings-group .setting-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; margin: 0; padding: 12px 16px; border: 0; border-top: 1px solid var(--hairline); border-radius: 0; box-shadow: none; box-sizing: border-box; background: transparent; color: var(--fg); font: 600 15px/1.3 var(--font); text-align: left; }
.settings-group .setting-row:first-child { border-top: 0; }
.settings-group .setting-row svg { flex: none; width: 22px; height: 22px; color: var(--muted); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.settings-group .setting-row .about { flex: 1; min-width: 0; display: grid; gap: 2px; }
.settings-group .setting-row .hint { color: var(--faint); font: 400 13px/1.5 var(--font); }
.settings-group .setting-row .title { flex: 1; min-width: 0; color: var(--fg); font: 600 15px/1.3 var(--font); }
.settings-group .setting-row .value, .settings-group .setting-row small { flex: 0 1 auto; color: var(--faint); font: 400 13px/1.5 var(--font); font-variant-numeric: tabular-nums; text-align: right; }
.settings-group .setting-row .chevron { width: 18px; height: 18px; color: var(--faint); }
.settings-group .setting-row.destructive .title, .settings-group .setting-row.destructive svg:not(.chevron) { color: var(--danger-text); }
body.host .settings-group .setting-row, body.host .sharecard .action { border-top-color: var(--hairline); }
body.host .settings-group .group > .setting-row { border-top-color: var(--hairline); }
@media (hover: hover) { .settings-group button.setting-row:not(:active):hover { background: color-mix(in srgb, var(--fg) 4%, transparent); } }
.settings-group .setting-row:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
#qr-sheet .qr { margin: var(--space-sm) 0 var(--space-md); }
#qr-sheet .link { display: block; min-height: 44px; margin: 0 0 var(--space-sm); align-content: center; border-radius: var(--radius-button); cursor: pointer; color: var(--fg); font: 500 15px/1.5 var(--mono); text-align: center; overflow-wrap: anywhere; }
#qr-sheet .link .link-host { color: var(--faint); }
#qr-sheet .link:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
#qr-sheet .link.open { user-select: all; -webkit-user-select: all; }
#qr-sheet .qr .tile { max-width: 280px; box-shadow: inset 0 0 0 1px var(--hairline); }
button.view-pending { width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: none; }
button.view-pending img { display: block; width: 56px; height: 56px; border-radius: var(--radius-button); object-fit: cover; }
#review-photo, #review-clip { display: block; width: 100%; max-height: 60vh; object-fit: contain; margin-bottom: var(--space-sm); }
#review-photo[hidden], #review-clip[hidden] { display: none; }
#review-sheet form, #review-delete-sheet form { margin-top: 8px; }
#review-sheet > button.delete-pending { margin-top: var(--space-md); }
.sharecard .action, #qr-sheet .action, #slideshow-sheet .action { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; margin: 0; padding: 0; border: 0; border-top: 1px solid var(--hairline); border-radius: 0; box-shadow: none; background: transparent; color: var(--link); font: 600 15px/1.3 var(--font); text-align: left; text-decoration: none; }
.sharecard .action { min-height: 56px; padding: 0; box-shadow: none; color: var(--fg); font: 600 14px/1.3 var(--font); }
.sharecard .group > .action:first-child { border-top: 0; }
.sharecard .action.paid-only { color: var(--muted); }
.settings-group .setting-row.paid-only { opacity: 0.5; }
.paid-only span:first-of-type { flex: 1 1 auto; }
#slideshow-sheet .action { border-top: 0; }
.action svg { flex: none; width: 22px; height: 22px; color: var(--muted); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
body.host :is(.setting-row, .action):active { box-shadow: none; transform: none; }
body.host .action:not(.paid-only):active { background: var(--line); }
.action:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media (hover: hover) { .sharecard .action:not(.paid-only, :active):hover { background: color-mix(in srgb, var(--fg) 4%, transparent); } }
@media (min-width: 600px) {
  section.event a.pill, section.event a.outline, section.event form:not(.check-row) > button:not(.action):not(:where(dialog.sheet *)) { width: auto; padding-left: 20px; padding-right: 20px; }
}
div.card h2:not(.section-label) { margin: 0 0 var(--space-md); font: 600 20px/1.25 var(--font); }
div.card form, div.card p { margin: 0; }
${SETTING_SHEET_CSS.trim()}
a.pill { justify-content: center; width: 100%; margin-top: 8px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font-weight: 600; text-decoration: none; }
a.outline { justify-content: center; width: 100%; box-sizing: border-box; border: 1px solid var(--hairline); border-radius: var(--radius-button); font-weight: 600; text-decoration: none; margin-top: 8px; }
@media print {
  body > *:not(#qr-sheet) { display: none; }
  #qr-sheet { position: static; display: block; box-shadow: none; animation: none; }
  #qr-sheet > *:not(.qr) { display: none; }
  .qr .tile { width: auto; max-width: none; padding: 0; }
  .qr svg { width: 15cm; max-width: none; height: 15cm; }
}
`;
