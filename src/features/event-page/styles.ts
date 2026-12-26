import { BAR_CSS } from "./bar-styles";
import { INVITATION_CSS } from "./invitation";
import { SCREEN_FIT_CSS } from "./screen-fit-styles";
import { BOTTOM_BAR_SCREEN, COMPUTER_SCREEN, FLOATING_BAR_SCREEN } from "./short-screen";
import { VIEWER_PHONE_CSS } from "./viewer-phone-styles";
import { VIEWER_STAGE_CSS } from "./viewer-stage-styles";
import { VIEWER_VIDEO_CSS } from "./viewer-video-styles";

export const EVENT_PAGE_CSS = `
button.open { display: block; width: 100%; min-height: 0; padding: 0; border: 0; border-radius: 0; background: var(--raised); margin: 0; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
button.open img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
figure[data-pending] { position: relative; }
figure[data-pending] button.open img { opacity: 0.5; }
small.pending { position: absolute; bottom: 6px; right: 6px; display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: var(--toast-material); color: var(--fg); pointer-events: none; }
small.pending svg { width: 18px; height: 18px; }
.clip-mark { position: absolute; bottom: 6px; left: 6px; display: flex; align-items: center; gap: 4px; height: 22px; padding: 0 7px 0 5px; border-radius: var(--radius-button); background: var(--toast-material); color: var(--fg); font: 500 12px/1 var(--mono); font-variant-numeric: tabular-nums; pointer-events: none; }
.clip-mark svg { width: 12px; height: 12px; fill: currentColor; }
#album-tools { display: flex; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#album-tools button { width: auto; margin: 0; min-height: 44px; padding: 4px 14px; font-size: 14px; }
svg.sprite { position: absolute; }
body.switching #grid figure { opacity: 0.5; transition: opacity 150ms; }
body.switching #toolbar::after { content: ""; width: 16px; height: 16px; border: 2px solid var(--fg); border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { body.switching #toolbar::after { animation-duration: 2s; } }
#select-toggle { width: auto; min-height: 44px; margin: 0 -12px 0 0; padding: 0 12px; background: transparent; color: var(--muted); border: 0; font: 600 14px/1 var(--font); }
body.event :is(#select-toggle, #filter-btn):hover { background: var(--surface-2); color: var(--fg); }
body.selecting #select-toggle { display: none; }
body.selecting #bar, body.event.selecting #bar { display: none; }
button.open { position: relative; }
.check { display: none; position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; box-sizing: border-box; border-radius: 50%; border: 1.5px solid var(--print-white); background: transparent; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35), inset 0 0 2px rgba(0, 0, 0, 0.2); align-items: center; justify-content: center; color: var(--accent-fg); }
.check svg { display: none; width: 14px; height: 14px; }
body.selecting .check { display: flex; }
button.open[aria-pressed="true"] .check { background: var(--accent); border-color: var(--accent); }
button.open[aria-pressed="true"] .check svg { display: block; }
button.open img { transition: transform 0.1s; }
button.open img.thumb:not(.loaded) { opacity: 0; }
button.open img.thumb.fade { transition: transform 0.1s, opacity 150ms ease-out; }
button.open[aria-pressed="true"] img { transform: scale(0.88); }
@media (prefers-reduced-motion: reduce) { button.open img, button.open img.thumb.fade { transition: none; } }
@media (pointer: fine) {
  #grid button.open { cursor: zoom-in; }
  body.selecting #grid button.open { cursor: default; }
}
#grid button.open:focus-visible { outline-offset: -2px; }
#grid button.open:focus-visible::after { content: ""; position: absolute; inset: 2px; border: 2px solid var(--bg); pointer-events: none; }
button.open:active img { filter: brightness(0.8); }
@media (prefers-reduced-motion: no-preference) { button.open:active img { transform: scale(0.96); transition-duration: var(--dur-fast); } }
${VIEWER_STAGE_CSS}
#top .actions { display: flex; align-items: center; gap: 4px; flex: none; }
#top .actions a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 8px; font-size: 14px; font-weight: 600; color: var(--fg); text-decoration: none; }
#upload-announce, #photo-announce, #page-announce { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#unsent-img { display: block; width: 100%; max-height: 50vh; object-fit: contain; border-radius: var(--radius-control); }
#unsent-reason { margin: var(--space-sm) 0 0; color: var(--fg); }
#unsent-reason.failed { color: var(--danger-text); }
.uploading { position: relative; min-width: 0; }
.uploading button.local { display: block; width: 100%; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 0; background: none; }
.uploading img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; transform: scale(0.82); border-radius: 8px; filter: grayscale(calc(1 - var(--p, 0))) opacity(calc(0.32 + 0.68 * var(--p, 0))); transition: filter var(--dur-base) var(--ease); }
.uploading button.local { background: var(--line); aspect-ratio: 1; }
.uploading .filename { display: none; position: absolute; inset: 0; padding: 8px 36px 8px 8px; box-sizing: border-box; align-items: center; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; overflow: hidden; text-align: left; }
.uploading.no-preview img { display: none; }
.uploading.no-preview .filename { display: flex; }
.uploading .cloud { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border-radius: 50%; background: radial-gradient(circle, transparent 11.5px, var(--track) 11.5px 13.5px, transparent 13.5px), var(--material); pointer-events: none; }
.uploading .cloud svg { display: block; width: 28px; height: 28px; fill: none; stroke: var(--fg); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.uploading .cloud .ring { transform: rotate(-90deg); transform-origin: 14px 14px; stroke: var(--fg); stroke-width: 2; }
.uploading .cloud .slash { display: none; }
.uploading[data-state="failed"] .cloud svg { stroke: var(--danger-text); }
.uploading[data-state="failed"] .cloud .slash { display: block; }
.uploading[data-state="failed"] .cloud .ring { display: none; }
#status button { display: flex; align-items: center; width: auto; min-height: 44px; margin: -14px -10px; padding: 14px 10px; border-radius: inherit; background: none; border: 0; color: inherit; font: inherit; text-decoration: underline; }
figure.revealing { animation: reveal-in 400ms ease-out backwards; animation-delay: var(--reveal-delay, 0ms); }
@keyframes reveal-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { figure.revealing { animation: none; } }
dialog.sheet.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { dialog.sheet.springing { transition: none; } }
#skip-link { position: absolute; left: -9999px; top: 0; }
#skip-link:focus-visible { left: var(--space-sm); top: var(--space-sm); z-index: 100; padding: 0 var(--space-md); background: var(--bg); color: var(--fg); border-radius: var(--radius-button); outline: 2px solid var(--fg); outline-offset: 2px; }
#days-left.soon { position: relative; display: inline-flex; align-items: center; width: auto; height: 22px; min-height: 0; margin: -3px 0; padding: 0 7px; border: 0; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); font-variant-numeric: tabular-nums; vertical-align: middle; }
#days-left.soon::after { content: ""; position: absolute; inset: -11px 0; }
@media (max-width: 359px) { #top:has(#days-left.soon) .count-word { display: none; } }
@media (max-width: 389px) { #top.has-cover:has(#days-left) .count-word { display: none; } }
#download-sheet a.button { display: flex; align-items: center; justify-content: center; min-height: 52px; margin-top: var(--space-md); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); text-decoration: none; font: 600 17px/1 var(--font); }
#download-sheet a.button:is(:hover, :active) { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
body.event #top.has-cover { padding-left: calc(var(--pad) + 52px); }
body.event #top #cover-open { position: absolute; left: var(--pad); top: calc(6px + env(safe-area-inset-top)); bottom: 10px; width: 40px; height: 40px; min-height: 0; margin: auto 0; padding: 0; border: 0; border-radius: 50%; background: var(--line); box-shadow: 0 0 0 1px var(--hairline); }
body.event #top #cover-open::after { content: ""; position: absolute; inset: -4px; }
body.event #admin-bar ~ #top #cover-open { top: 6px; }
body.event #top.compact #cover-open { bottom: var(--space-sm); }
#cover-open img { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
#cover-open:active img { opacity: 0.8; }
body.event #top h1.long { font-size: 15px; }
body.event #top.compact h1 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; line-clamp: 1; overflow: hidden; }
body.event .tab, body.event #top .actions { user-select: none; -webkit-user-select: none; }
body.event #top .actions { position: fixed; left: 0; right: 0; bottom: calc(26px + env(safe-area-inset-bottom)); height: 72px; display: flex; align-items: center; padding: 0 var(--space-md); pointer-events: none; }
body.event.selecting #top .actions { display: none; }
body.event #top .actions > * { pointer-events: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; width: auto; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--fg); text-decoration: none; font: 600 14px/1 var(--font); }
body.event #top .actions > [hidden] { display: none; }
body.event #top .actions > :focus-visible { outline-color: var(--fg); }
body.event #top #download-all { margin-left: auto; }
body.event .action-icon { display: grid; place-items: center; box-sizing: border-box; width: 44px; height: 44px; border-radius: var(--radius-pill); border: 1px solid var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); }
body.event #top .actions > :active .action-icon { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none; }
body.event .action-icon svg { width: 20px; height: 20px; }
body.event #me-initial { background: var(--line); box-shadow: none; font: 600 18px/1 var(--font); }
body.event #me:not([aria-label]) #me-initial { border: 1px dashed var(--faint); background: transparent; }
body.event #me { position: relative; }
body.event #me-count { position: absolute; bottom: calc(100% - 14px); left: calc(100% - 12px); box-sizing: border-box; min-width: 18px; min-height: min-content; height: 18px; padding: 0 5px; border-radius: var(--radius-pill); background: var(--raised); border: 1px solid var(--hairline); color: var(--fg); font: 500 11px/16px var(--mono); font-variant-numeric: tabular-nums; text-align: center; white-space: nowrap; }
body.event #me-count[hidden] { display: none; }
body.event .action-label { max-width: 6rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media ${FLOATING_BAR_SCREEN} {
  body.event #top:not(.compact) { padding-right: calc(var(--pad) + 352px); }
  body.event #top .actions { position: absolute; left: auto; right: var(--pad); top: calc(6px + env(safe-area-inset-top)); bottom: 10px; height: 36px; margin: auto 0; padding: 0; gap: var(--space-sm); justify-content: flex-end; pointer-events: auto; }
  body.event #admin-bar ~ #top .actions { top: 6px; }
  body.event #top .actions > * { flex-direction: row; gap: var(--space-sm); min-width: 0; min-height: 36px; padding: 0 14px 0 12px; border: 1px solid var(--hairline); border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); }
  body.event #top .actions > :active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none; }
  body.event #top #download-all { margin-left: 0; }
  body.event #top .actions > :focus-visible { outline-color: var(--fg); }
  body.event #top #download-all .action-icon { width: auto; height: auto; border: 0; background: transparent; box-shadow: none; }
  body.event #top #me { order: 1; padding-left: 6px; }
  body.event #me-count { position: static; min-width: 0; height: auto; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; }
  body.event #me-count::before { content: "· "; }
  body.event #me .action-icon { width: 24px; height: 24px; font-size: 11px; }
  body.event #top.compact .actions { display: none; }
}
body.event #admin-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: var(--space-md); padding: 0 max(var(--space-md), calc((100% - var(--photos)) / 2)); padding-top: env(safe-area-inset-top); background: var(--surface-2); color: var(--muted); font-size: 13px; }
body.event #admin-bar a svg { flex: none; width: 20px; height: 20px; margin-left: -6px; }
body.event #admin-bar a { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; color: var(--fg); font-weight: 600; text-decoration: none; }
@media (max-width: 479px) { body.event #admin-bar span { display: none; } }
body.event #new-photos:not([hidden]) { flex: none; width: auto; margin: var(--space-sm) 0 0; min-height: 44px; padding: 10px 18px; border: 0; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font: 600 14px/20px var(--font); box-shadow: var(--shadow-2); }
body.event #top.compact { padding-bottom: var(--space-sm); border-bottom-color: var(--hairline); }
body.event #top.compact h1 { -webkit-line-clamp: 1; line-clamp: 1; font-size: 15px; }
body.event #top.compact #dateline { display: none; }
body.event #grid figure { min-height: 0; }
.event > main > :is(#toolbar, #chips, #empty, #highlights-note, #try-out) { margin-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); width: auto; }
body.event #toolbar #tabs[hidden] { display: none; }
body.event #filter-btn { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: transparent; color: var(--muted); border: 0; }
body.event #filter-btn svg { width: 22px; height: 22px; }
body.event #filter-btn[hidden], .needs-photos[hidden] { display: none; }
#chips { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
#chips:has(.chip) { padding-bottom: var(--space-sm); }
body.event .chip { position: relative; width: auto; min-height: 36px; margin: 0; padding: 0 14px; border: 1px solid var(--hairline); border-radius: var(--radius-pill); background: var(--raised); color: var(--fg); font: 600 13px/1.25 var(--font); }
body.event .chip::after { content: ""; position: absolute; inset: -5px 0; }
dialog.sheet label.choice { display: flex; align-items: center; gap: var(--space-sm); min-height: 48px; margin: 0; }
dialog.sheet .choice-count { flex: none; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
dialog.sheet #album-tools button { width: 100%; min-height: 48px; margin: var(--space-sm) 0 0; font-size: inherit; }
dialog.sheet #album-tools { display: flex; flex-direction: column; }
#name-sheet h2 { line-height: 1.2; }
#name-form { display: flex; flex-direction: column; }
#name-sheet #name-error { order: 1; margin: 8px 0 0; font-size: 13px; line-height: 1.45; }
#name-form:has(> #name-error:not([hidden])) input { border-color: var(--danger-text); }
#name-form > button { order: 2; margin-top: 20px; }
#album-pick-list { list-style: none; margin: 0; padding: 0; }
#album-pick-list button { padding-block: 10px; text-align: left; }
#album-pick-list button[aria-pressed="true"] { border-color: var(--fg); font-weight: 600; }
body.event #tabs .tab { max-width: calc(100% - var(--space-lg)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 599px) { body.event #toolbar #tabs .tab { padding-inline: 9px; } }
@media (min-width: 600px) { body.event #roll { grid-template-columns: repeat(4, 1fr); } }
@media (min-width: 900px) { body.event #roll { grid-template-columns: repeat(5, 1fr); } }
@media (min-width: 1200px) { body.event #roll { grid-template-columns: repeat(6, 1fr); } }
.welcome { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: var(--space-sm); min-width: 0; margin: 0; padding: 22px 20px 20px 22px; color: var(--fg); overflow-wrap: anywhere; }
.welcome.filtered { display: none; }
.welcome p { grid-area: 1 / 1 / 2 / -1; margin: 0 0 2px; max-width: 32ch; font: 400 22px/1.32 var(--font); letter-spacing: -0.01em; text-wrap: balance; text-indent: -0.42em; }
.welcome p::before { content: "“"; } .welcome p::after { content: "”"; }
.welcome h2 { margin: 0; padding-block: 14px; color: var(--muted); font: 600 13px/1.25 var(--font); }
.welcome button { width: auto; min-height: 44px; margin: 0 -12px 0 0; padding: 0 12px; border: 0; background: transparent; color: var(--muted); font: 600 14px/1 var(--font); }
@media (hover: hover) { #welcome-dismiss:hover { background: var(--surface-2); color: var(--fg); } }
.day-divider { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: baseline; margin: 0; padding: 20px 16px 10px; border-top: 1px solid var(--hairline); color: var(--fg); font: 600 13px/16px var(--font); }
.day-divider::after { content: attr(data-count) / ""; color: var(--faint); font: 500 12px/16px var(--mono); font-variant-numeric: tabular-nums; }
@media (min-width: 1232px) { .day-divider, .welcome { padding-inline: 0; } }
.day-divider[hidden] { display: none; }
html.welcome-dismissed .welcome { display: none; }
body.event #empty, body.event #empty-mine { position: fixed; left: 0; right: 0; bottom: calc(128px + env(safe-area-inset-bottom)); margin: 0; text-align: center; color: var(--muted); pointer-events: none; }
body.event div#empty { top: 55%; bottom: auto; transform: translateY(-50%); padding: 0 var(--space-lg); }
body.event #toolbar:has(#tabs:not([hidden])) ~ :is(#empty, #empty-mine) { position: static; transform: none; margin-top: 48px; }
body.event #empty h2 { margin: 0 0 var(--space-xs); color: var(--fg); font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; }
body.event #empty p { max-width: 30ch; margin: 0 auto; line-height: 1.6; text-wrap: balance; }
body.event #empty button { pointer-events: auto; }
body.event #roll:has(.uploading) ~ #empty { display: none; }
body.event #roll:has(.uploading) ~ #empty-mine { display: none; }
@media ${BOTTOM_BAR_SCREEN} { body.event #toolbar:has(#tabs[hidden]) ~ #empty.to-shutter::after { content: "↓"; display: block; font-size: 20px; line-height: 1; margin-top: var(--space-xs); } }
body.event #empty[hidden], body.event #empty-mine[hidden] { display: none; }
${BAR_CSS}
#digest-open { display: block; width: auto; min-height: 44px; margin: var(--space-md) auto; padding: 0 var(--space-md); border: 0; background: transparent; box-shadow: none; color: var(--fg); font: 600 14px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
${INVITATION_CSS}
#me-sheet a.create-event { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; color: var(--fg); font: 600 14px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
#me-sheet a.create-event { display: flex; margin-top: var(--space-sm); }
#digest { margin-top: var(--space-md); }
#digest .row { display: grid; gap: var(--space-sm); }
#digest input { max-width: none; margin: 0; }
#digest-status:empty { display: none; }
figure > button.like, figure > button.star { display: none; }
button.like { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 400; }
button.like svg { width: 16px; height: 16px; }
button.like[aria-pressed="true"] { color: var(--fg); }
button.like[aria-pressed="true"] svg { fill: currentColor; animation: like-pop 200ms ease-out; }
@keyframes like-pop { 50% { transform: scale(1.35); } }
@media (prefers-reduced-motion: reduce) { button.like[aria-pressed="true"] svg { animation: none; } }
button.star { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); }
button.star svg { width: 16px; height: 16px; }
button.star[aria-pressed="true"] { color: var(--fg); }
button.star[aria-pressed="true"] svg { fill: currentColor; }
#viewer .pill.star { color: var(--fg); }
#highlight-note { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); margin: 0; padding: 12px 18px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); box-shadow: var(--shadow-2); color: var(--fg); font: 600 14px/20px var(--font); text-align: center; opacity: 0; pointer-events: none; transition: opacity 0.15s; z-index: 5; }
#highlight-note.show { opacity: 1; }
#viewer .pill[aria-pressed="true"] svg { fill: currentColor; }
#likers { margin: 0; padding: 0; list-style: none; }
#likers li { padding: 12px 0; border-top: 1px solid var(--hairline); }
#likers li:first-child { border-top: 0; }
#viewer .pill.like { width: auto; min-width: 44px; padding: 0 12px; gap: var(--space-xs); color: var(--fg); font-variant-numeric: tabular-nums; }
#comments-panel { position: fixed; inset: auto 0 0 0; z-index: 5; display: none; flex-direction: column; max-height: 72vh; max-height: 72dvh; padding: 20px 0 env(safe-area-inset-bottom); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised); box-shadow: var(--shadow-sheet); }
#comments-panel.open { display: flex; animation: sheet-up var(--dur-sheet) var(--ease-sheet); touch-action: none; }
@media (prefers-reduced-motion: reduce) { #comments-panel.open { animation-name: sheet-fade; } }
#comments-panel.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { #comments-panel.springing { transition: none; } }
#comments-panel #comments { touch-action: pan-y; }
@media (max-width: 599px) { #comments-panel::before { content: ""; position: absolute; top: var(--space-sm); left: 50%; width: 36px; height: 5px; margin-left: -18px; border-radius: 3px; background: var(--hairline-strong); pointer-events: none; } }
#comments-scrim { position: fixed; inset: 0; z-index: 4; background: var(--scrim); }
#comments-scrim[hidden] { display: none; }
#comments-panel .panel-head { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--space-md) var(--space-sm); }
#comments-panel h2 { margin: 0; font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; }
#comment-count { margin-left: 4px; color: var(--muted); font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; letter-spacing: normal; }
#comments-panel .panel-head button { width: 44px; min-height: 44px; margin: 0 -12px 0 0; padding: 0; border: 0; border-radius: var(--radius-button); background: transparent; box-shadow: none; color: var(--muted); display: flex; align-items: center; justify-content: center; }
@media (hover: hover) { #comments-panel .panel-head button:hover { background: var(--surface-2); color: var(--fg); } }
#comments { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-md); font-size: 14px; overflow-wrap: anywhere; }
#comments-btn-count { margin-left: 4px; font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; }
#viewer #comments-btn { width: auto; min-width: 44px; padding: 0 12px; }
@media (min-width: 900px) {
  #viewer > div.col { flex-direction: row; }
}
@media (min-width: 900px) {
  #comments-panel, #comments-panel.open { position: static; display: flex; flex: none; width: 22rem; max-height: none; border-radius: 0; box-shadow: none; animation: none; border-left: 1px solid var(--hairline); padding-top: calc(var(--space-md) + env(safe-area-inset-top)); }
  #comments-scrim { display: none; }
  #comments-panel .panel-head button, #comments-btn { display: none !important; }
}
#comments .comment { display: grid; grid-template-columns: 32px 1fr auto; column-gap: var(--space-sm); align-items: start; padding: var(--space-sm) 0; }
#comments .avatar { grid-row: 1 / span 2; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: var(--line-dark); border: 1px solid var(--hairline); color: var(--fg); font: 600 13px/1 var(--font); }
#comments p { grid-column: 2; grid-row: 1 / span 2; margin: 0; font: 400 15px/1.6 var(--font); }
#comments .by { display: block; font: 600 14px/1.4 var(--font); } #comments .host-tag { display: inline-flex; align-items: center; height: 22px; margin-left: 6px; padding: 0 7px; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); vertical-align: middle; } #comments .tag-only .host-tag { margin-left: 0; }
#comments time { grid-column: 3; grid-row: 1; color: var(--faint); font: 500 12px/20px var(--mono); }
#comments button { grid-column: 2 / span 2; justify-self: start; width: auto; min-height: 44px; margin: 0 0 0 -10px; padding: 0 10px; font-size: 12px; background: transparent; color: var(--muted-dark); border-color: transparent; box-shadow: none; }
@media (hover: hover) { #comments button:hover { background: var(--surface-2); color: var(--fg); } }
#viewer .who-box { flex: 1; min-width: 0; display: flex; flex-direction: column; }
#viewer #when { color: var(--muted); font: 500 12px/16px var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer .when-line { display: flex; flex-wrap: wrap; column-gap: 12px; min-width: 0; }
#viewer #liked-by { position: relative; width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: transparent; box-shadow: none; color: var(--fg); font: 600 13px/16px var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; pointer-events: auto; }
#viewer #liked-by[hidden] { display: none; }
#viewer #liked-by::after { content: ""; position: absolute; inset: -14px -8px; }
#viewer #position { display: none; color: var(--muted); font: 500 12px/16px var(--mono); font-variant-numeric: tabular-nums; } #viewer #waiting-note { color: var(--fg); font: 500 13px/18px var(--font); }
#viewer .pill .label { display: none; font: 600 14px/1 var(--font); }
#viewer .pill .n { order: 1; font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; }
@media ${COMPUTER_SCREEN} {
  #viewer .pill:has(.label) { width: auto; padding: 0 16px; gap: var(--space-sm); }
  #viewer .pill .label { display: inline; order: 2; }
}
#comment-form { position: relative; display: flex; align-items: center; gap: 8px; padding: var(--space-sm) var(--space-md); }
#comment-form input { flex: 1; min-width: 0; min-height: 44px; max-width: none; height: 52px; margin: 0; padding: 0 76px 0 18px; border-radius: var(--radius-pill); background: var(--raised); color: var(--fg); border: 1px solid var(--hairline-strong); font: 400 16px/1.25 var(--font); }
#comment-form:has(#comment-chars:not([hidden])) input { padding-right: 112px; }
#comment-form #comment-chars { position: absolute; right: calc(var(--space-md) + 76px); font: 500 12px/1 var(--mono); color: var(--muted); }
#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; background: var(--fg); border: 2px solid transparent; background-clip: padding-box; color: var(--body-black); min-width: 44px; padding: 0 14px; border-radius: var(--radius-pill); font: 600 14px/1 var(--font); position: absolute; right: calc(var(--space-md) + 4px); }
#viewer a.pill { text-decoration: none; }
#viewer #delete { color: var(--void-red); border-color: var(--void-red); }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
#viewer { max-width: 100vw; max-height: 100vh; max-height: 100dvh; width: 100%; height: 100%; margin: 0; padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); border: 0; color: var(--fg); }
#viewer { color-scheme: dark; --bg: #0f0f0f; --fg: #e8e8e8; --raised: #1f1f1f; --surface-2: #282828; --surface-3: #3a3a3a; --muted: #b4b4b4; --faint: #989898; --dim: #5c5c5c; --line: #303030; --accent: var(--fg); --accent-fg: var(--bg); --danger-text: #f37e61; --hairline: rgba(255, 255, 255, 0.12); --hairline-strong: rgba(255, 255, 255, 0.2); --toast-material: rgba(58, 58, 58, 0.92); --scrim: rgba(0, 0, 0, 0.62); --shadow-key: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 0 rgba(0, 0, 0, 0.56), 0 2px 3px rgba(0, 0, 0, 0.32); --shadow-2: 0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.16), 0 3px 5px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24), 0 32px 48px rgba(0, 0, 0, 0.28); --shadow-3: var(--shadow-2); --shadow-sheet: 0 -1px 0 rgba(255, 255, 255, 0.12), 0 -20px 60px -20px rgba(0, 0, 0, 0.8); }
#viewer .col { position: relative; display: flex; flex-direction: column; height: 100%; }
#viewer .step { display: flex; align-items: center; justify-content: center; position: absolute; top: 50%; z-index: 1; width: 44px; height: 44px; margin: -22px 0 0; padding: 0; border: 0; border-radius: 50%; background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); transition: opacity var(--dur-base) var(--ease); }
#viewer .step[hidden] { display: none; }
@media (pointer: coarse) { #viewer .step { touch-action: none; } #stage.zoomed ~ .step { display: none; } }
#prev { left: 12px; }
#next { right: 12px; }
#viewer-bar { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.6)); transition: opacity var(--dur-base) var(--ease); }
@media (min-width: 900px) {
  #viewer { --bar-height: calc(68px + env(safe-area-inset-bottom)); }
  #viewer #position { display: block; }
  #viewer #stage { padding-block: var(--bar-height); }
  #viewer:has(#comments-panel) #viewer-bar { right: 22rem; }
  #viewer:has(#comments-panel) #next { right: calc(22rem + 12px); }
}
@media (prefers-reduced-motion: reduce) { #viewer-bar { transition: none; } }
#viewer .round { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: 12px; z-index: 1; width: 44px; height: 44px; padding: 0; margin: 0; border-radius: 50%; border: 0; background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); display: flex; align-items: center; justify-content: center; }
#viewer .info { overflow-wrap: normal; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); }
#viewer #who { flex: 1; font: 600 15px/20px var(--font); color: var(--fg); min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer .actions { flex: none; display: flex; gap: 4px; align-items: center; }
#viewer .pill { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border-radius: var(--radius-pill); border: 0; background: transparent; color: var(--fg); font: 600 14px/1 var(--font); transition: background-color var(--dur-fast) var(--ease); }
#viewer .pill.busy { opacity: 0.5; cursor: progress; }
#viewer .pill:active { background: rgba(255, 255, 255, 0.1); }
@media (hover: hover) { #viewer .pill:hover { background: rgba(255, 255, 255, 0.1); } }
#cover-view { color-scheme: dark; --fg: #e8e8e8; --toast-material: rgba(58, 58, 58, 0.92); width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; overflow: hidden; background: var(--photo-ground); transition: opacity var(--dur-base) var(--ease); }
#cover-view img { display: block; width: 100%; height: 100%; object-fit: contain; transform-origin: 36px 36px; transition: transform var(--dur-base) var(--ease); }
#cover-view > button { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: calc(12px + env(safe-area-inset-left)); z-index: 1; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: var(--toast-material); color: var(--fg); }
#cover-view > button svg { width: 22px; height: 22px; }
#cover-view > #toast { bottom: calc(var(--space-md) + env(safe-area-inset-bottom)); }
@starting-style { #cover-view[open] { opacity: 0; } #cover-view[open] img { transform: scale(0.3); } }
@media (prefers-reduced-motion: reduce) { #cover-view, #cover-view img { transition: none; } }
#viewer { background: color-mix(in srgb, var(--photo-ground) calc(var(--fade, 1) * 100%), transparent); }
#viewer::backdrop { background: transparent; }
#flyer { position: fixed; transform-origin: center; pointer-events: none; }
#flyer > * { display: block; width: 100%; height: 100%; object-fit: cover; }
#viewer.flying #slide-full { opacity: 0; }
@media (min-width: 600px) and (max-width: 899px) {
  #comments-panel { inset: 0; margin: auto; height: fit-content; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding-bottom: var(--space-md); border-radius: var(--radius-sheet); animation: none; }
}
${VIEWER_VIDEO_CSS}${VIEWER_PHONE_CSS}${SCREEN_FIT_CSS}`;
