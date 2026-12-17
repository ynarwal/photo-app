export const HOST_EVENT_STYLESHEET_CSS = `
section.event { border-top: 1px solid var(--line); }
.appbar + section.event { border-top: 0; }
.switch-row.saving::before { content: ""; order: 1; margin-left: auto; width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 0.7s linear infinite; }
.switch-row.saving input[role="switch"] { order: 2; opacity: 0.6; cursor: default; }
@media (prefers-reduced-motion: reduce) { .switch-row.saving::before { animation-duration: 2s; } }
.settings-group .setting-row:active { background: var(--line); }
body.host section.event { border-top: 0; }
body.host a.pill { color: var(--print-white); }
body.host .linkrow button.icon { color: var(--link); border: 0; }
`;

export const HOST_EVENT_CSS = `
.qr { display: flex; justify-content: center; margin: 8px 0; }
.qr .tile { background: #fff; border-radius: 16px; padding: 16px; width: 100%; max-width: 232px; box-sizing: border-box; line-height: 0; }
.qr svg { width: 100%; height: auto; }
.linkrow { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.linkrow .link { flex: 1 0 100%; min-width: 0; color: var(--muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.hour-axis { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0; }
.tile { display: flex; flex-direction: column; gap: 6px; padding: 16px; border-radius: 12px; background: var(--raised); border: 1px solid var(--line); }
.tile-number { font: 700 1.75rem/1 var(--font-counter); font-variant-numeric: tabular-nums; }
.tile-label { font-size: 0.75rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
.tile-hint { font-size: 0.8125rem; line-height: 1.3; color: var(--muted); }
.chart { position: relative; }
.chart-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; text-align: center; color: var(--muted); pointer-events: none; }
.hours .bar:hover, .hours .bar:focus { fill: var(--line); outline: none; }
.linkrow button.icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); }
.linkrow button[hidden] { display: none; }
.linkrow svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.event-header { margin: 0 0 24px; }
.cover-hero { position: relative; aspect-ratio: 16 / 9; background: var(--raised); overflow: hidden; }
.cover-hero:empty { display: none; }
.cover-hero img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cover-hero .change-cover { position: absolute; right: 8px; bottom: 8px; width: auto; min-height: 36px; margin: 0; padding: 0 12px; border: 0; border-radius: 999px; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 14px; font-weight: 600; }
.cover-hero .cover-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; width: 100%; height: 100%; margin: 0; border: 2px dashed var(--line); border-radius: 0; background: transparent; color: var(--muted); font-weight: 600; box-sizing: border-box; }
.cover-hero .cover-empty svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.event-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 16px 0 0; color: var(--muted); }
.event-row .extend-soon { flex: 1 1 100%; width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: transparent; color: var(--link); font: inherit; text-align: left; text-decoration: underline; }
.event-row .guest-count { flex: 1; white-space: nowrap; }
.event-row a.pill { width: auto; margin: 0; min-height: 48px; padding: 0 20px; }
.appbar .counter { flex: none; padding: 2px 8px; border-radius: var(--radius-counter); background: var(--counter-black); color: var(--print-white); font: 700 1.25rem/1.3 var(--font-counter); }
.appbar .last-photo { flex: 1 0 100%; grid-column: 1 / -1; order: 4; margin: 0; font-size: 0.8125rem; opacity: 0.7; }
.appbar .dateline { flex: 1 0 100%; grid-column: 1 / -1; order: 3; margin: 0; font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.85; }
.appbar:has(.counter) h1 { min-width: 0; }
.appbar:has(.counter) .counter { grid-column: 3; }
.appbar:has(.counter) { flex-wrap: wrap; background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); backdrop-filter: none; -webkit-backdrop-filter: none; }
.appbar:has(.counter) .back { color: var(--print-white); }
.sharecard .group { border-radius: 12px; background: var(--raised); border: 1px solid var(--line); overflow: hidden; margin-bottom: 16px; }
.sharecard .linkrow { flex-wrap: nowrap; min-height: 48px; margin: 0; padding-left: 16px; }
.sharecard .linkrow .link { flex: 1 1 auto; cursor: pointer; box-sizing: border-box; min-height: 44px; padding-block: 10px; }
.linkrow .link.open { white-space: normal; overflow-wrap: anywhere; user-select: all; -webkit-user-select: all; }
.sharecard .group > .note { margin: 0; padding: 0 16px 8px; }
.sharecard form { margin: 0; }
.slideshow-device { display: flex; align-items: center; gap: 16px; margin-top: 8px; padding: 12px 16px 0; border-top: 1px solid var(--line); }
.slideshow-device .slideshow-qr { flex: none; width: 96px; height: 96px; background: #fff; border-radius: 8px; padding: 4px; box-sizing: border-box; line-height: 0; }
.slideshow-device .slideshow-qr svg { width: 100%; height: 100%; }
.slideshow-device .slideshow-text { color: var(--muted); font-size: 0.875rem; margin: 0; overflow-wrap: anywhere; }
.settings-group { margin-bottom: 16px; }
.check-row { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border-top: 1px solid var(--line); font-weight: 600; }
.check-row:first-child { border-top: 0; }
.check-row button { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--fg); font: inherit; text-align: left; }
.check-row .tick { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border: 2px solid var(--muted); border-radius: 50%; font-size: 0.875rem; }
.check-row .tick.done { background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
.check-row[data-done="1"] .title { color: var(--muted); }
.settings-group .group { border-radius: 12px; background: var(--raised); border: 1px solid var(--line); overflow: hidden; }
.settings-group .setting-row { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--fg); font-family: inherit; font-size: 1rem; font-weight: 600; line-height: 1.3; text-align: left; }
.settings-group .setting-row:first-child { border-top: 0; }
.settings-group .setting-row svg { flex: none; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.settings-group .setting-row .title { flex: 1; min-width: 0; }
.settings-group .setting-row .value { flex: none; color: var(--muted); font-weight: 400; }
.settings-group .setting-row .chevron { width: 18px; height: 18px; color: var(--muted); }
.settings-group .setting-row.destructive .title, .settings-group .setting-row.destructive svg:not(.chevron) { color: var(--danger-text); }
body.host .settings-group .setting-row, body.host .sharecard .action { border-top-color: var(--line); }
.settings-group .setting-row:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
#qr-sheet .qr .tile { max-width: 280px; }
button.view-pending { width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: none; }
button.view-pending img { display: block; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; }
#review-photo { display: block; width: 100%; max-height: 60vh; object-fit: contain; margin-bottom: var(--space-sm); }
#review-sheet form, #review-delete-sheet form { margin-top: 8px; }
.sharecard .action, #qr-sheet .action, #slideshow-sheet .action { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 52px; margin: 0; padding: 0 16px; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--link); font-family: inherit; font-size: 1rem; font-weight: 600; line-height: 1.3; text-align: left; text-decoration: none; }
.sharecard .action.paid-only, .settings-group .setting-row.paid-only { color: var(--muted); }
.paid-only span:first-of-type { flex: 1 1 auto; }
.paid-only .plan-stamp { flex: none; padding: 0 var(--space-sm); border: 1px solid var(--line); border-radius: var(--radius-counter); font: 700 0.8125rem/1.5 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
#qr-sheet .action { margin-top: 8px; border-top: 0; }
#qr-sheet .action + .action { margin-top: 0; border-top: 1px solid var(--line); }
.action svg { flex: none; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.action:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media (hover: hover) { .sharecard .action:not(.paid-only):hover { background: color-mix(in srgb, var(--fg) 6%, transparent); } }
@media (min-width: 600px) {
  section.event a.pill, section.event a.outline, section.event form:not(.check-row) > button:not(.action) { width: auto; padding-left: 20px; padding-right: 20px; }
}
div.card h2:not(.section-label) { font-size: 17px; margin: 8px 0; }
div.card form, div.card p { margin: 0; }
.note { color: var(--muted); font-size: 0.875rem; margin: 0 0 8px; }
.cover-row { display: flex; align-items: center; gap: 12px; margin: 0 0 8px; }
.cover-row > span:not(.cover-preview) { flex: 1; }
dialog.sheet .cover-row button { width: auto; min-height: 48px; margin: 0; }
.cover-preview { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); }
#cover-sheet .cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; max-height: 55vh; overflow-y: auto; margin-top: var(--space-sm); }
dialog.sheet button.tile { margin: 0; padding: 0; min-height: 0; aspect-ratio: 1; border: 0; border-radius: 0; background: var(--line); overflow: hidden; }
dialog.sheet button.tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
dialog.sheet button.tile[aria-current="true"] { outline: 3px solid var(--accent); outline-offset: -3px; }
textarea { display: block; width: 100%; margin-top: 4px; padding: 8px 12px; font: inherit; font-size: 16px; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; }
textarea:focus { outline: none; border-color: var(--accent); }
.welcome-form .note { margin-top: 0; }
.welcome-form .char-count { margin-top: 4px; text-align: right; }
.welcome-form .char-count.near-limit { color: var(--danger-text); }
a.pill { justify-content: center; width: 100%; margin-top: 8px; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; text-decoration: none; }
a.outline { justify-content: center; width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 999px; font-weight: 700; text-decoration: none; margin-top: 8px; }
@media print {
  body > *:not(#qr-sheet) { display: none; }
  #qr-sheet { position: static; display: block; box-shadow: none; animation: none; }
  #qr-sheet > *:not(.qr) { display: none; }
  .qr .tile { width: auto; max-width: none; padding: 0; }
  .qr svg { width: 15cm; max-width: none; height: 15cm; }
}
`;
