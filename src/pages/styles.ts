import { WRAPPER_FONT_FACE, WRAPPER_FONT_STACK } from "../fonts";

const STYLES_CSS = `
${WRAPPER_FONT_FACE}
:root { color-scheme: dark; --bg: var(--body-black); --fg: var(--print-white); --muted: var(--muted-dark); --line: var(--line-dark); --raised: var(--body-raised); --accent: var(--wrapper-cobalt); --accent-fg: var(--print-white); --link: var(--print-white); --danger-text: var(--void-red); }
@media (prefers-color-scheme: light) { :root { color-scheme: light; --bg: var(--print-white); --fg: var(--ink); --muted: var(--muted-light); --line: var(--line-light); --raised: #ffffff; --link: var(--wrapper-cobalt); --danger-text: var(--ink); } }
:root { --wrapper-cobalt: #1f4fd8; --wrapper-cobalt-deep: #163a9e; --flash-yellow: #ffd23f; --body-black: #111214; --body-raised: #1c1d21; --counter-black: #000000; --print-white: #f4f5f7; --ink: #0f1115; --muted-dark: #8b8f98; --muted-light: #5b606b; --line-dark: #2a2c31; --line-light: #d5d8de; --void-red: #e5484d; --font-wrapper: ${WRAPPER_FONT_STACK}; --font-counter: ui-monospace, "SF Mono", "Roboto Mono", Menlo, monospace; --space-xs: 4px; --space-sm: 8px; --space-md: 16px; --space-lg: 24px; --space-xl: 32px; --radius-counter: 6px; --radius-control: 12px; --radius-sheet: 20px; --radius-pill: 999px; --column: 40rem; --photos: 75rem; }
@media (prefers-contrast: more) { :root { --muted: var(--fg); --muted-dark: var(--print-white); --muted-light: var(--ink); --line-dark: #8b8f98; --line-light: #5b606b; } }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
body { font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0 auto; padding: 16px 16px calc(88px + env(safe-area-inset-bottom)); max-width: 40rem; overflow-wrap: anywhere; background: var(--bg); color: var(--fg); }
a { color: var(--link); }
section.event { border-top: 1px solid var(--line); }
.appbar + section.event { border-top: 0; }
a.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 8px 0; color: var(--fg); text-decoration: none; }
a.row .cover { flex: none; width: 56px; height: 56px; border-radius: 8px; object-fit: cover; background: var(--line); display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700; color: var(--fg); }
a.row .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
a.row strong { font-size: 17px; }
a.row small { color: var(--muted); font-size: 13px; }
a.row .chev { flex: none; color: var(--muted); }
.warn { color: var(--fg); font-weight: 700; }
form.card, div.card { border: 1px solid var(--line); border-radius: 16px; padding: 4px 16px 12px; margin: 16px 0; }
button.danger { background: transparent; color: var(--danger-text); border-color: var(--void-red); }
label { display: block; margin: 12px 0; }
input, button { font: inherit; font-size: 16px; min-height: 44px; padding: 8px 12px; }
input:not([type="checkbox"]) { display: block; width: 100%; margin-top: 4px; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; }
input:focus { outline: none; border-color: var(--accent); }
body :is(input, textarea):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.switch-row small { display: block; font-size: 0.8rem; opacity: 0.7; font-weight: 400; }
#optin-row { margin-top: 16px; }
input[role="switch"] { appearance: none; position: relative; flex: none; width: 52px; height: 32px; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 999px; background: var(--line); cursor: pointer; transition: background 0.15s; }
input[role="switch"]::before { content: ""; position: absolute; top: 3px; left: 3px; width: 26px; height: 26px; border-radius: 50%; background: var(--print-white); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4); transition: transform 0.15s; }
input[role="switch"]:checked { background: var(--accent); }
input[role="switch"]:checked::before { transform: translateX(20px); }
input[role="switch"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
input[type="file"] { padding: 8px 0; }
fieldset.mode { border: 0; margin: 12px 0; padding: 0; }
fieldset.mode legend { padding: 0; }
fieldset.mode label { display: grid; grid-template-columns: auto 1fr; column-gap: 12px; align-items: center; margin: 8px 0; }
fieldset.mode input { display: block; width: 24px; min-height: 0; height: 24px; margin: 0; padding: 0; }
fieldset.mode .note { grid-column: 2; margin: 0; color: var(--muted); font-size: 0.875rem; }
input[type="date"] { appearance: none; -webkit-appearance: none; min-width: 0; text-align: left; }
input[type="date"]::-webkit-date-and-time-value { text-align: left; margin: 0; }
button { cursor: pointer; border: 1px solid var(--accent); border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-weight: 700; padding: 8px 20px; }
button.secondary, button.copy, button.share { background: transparent; color: var(--link); }
button { -webkit-tap-highlight-color: transparent; }
:where(button):active { background: var(--wrapper-cobalt-deep); border-color: var(--wrapper-cobalt-deep) }
button:is(.secondary, .copy, .share):active { background: color-mix(in srgb, var(--fg) 10%, transparent) }
button.danger:active { background: color-mix(in srgb, var(--void-red) 15%, transparent) }
@media (prefers-reduced-motion: no-preference) { button { transition: transform 0.1s, background-color 0.1s; } :where(button):active { transform: scale(0.97); } }
button:focus-visible, a.cta:focus-visible, a.pill:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
summary, a { display: inline-flex; align-items: center; min-height: 44px; }
form button, p button { width: 100%; margin: 4px 0; }
button.open { display: block; width: 100%; min-height: 0; padding: 0; border: 0; border-radius: 0; background: var(--raised); margin: 0; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
button.open img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
figure { margin: 0; }
figure[data-pending] { position: relative; }
figure[data-pending] button.open img { opacity: 0.5; }
small.pending { position: absolute; bottom: 6px; right: 6px; display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: rgba(0, 0, 0, 0.6); color: var(--print-white); pointer-events: none; }
small.pending svg { width: 18px; height: 18px; }
.invited { list-style: none; margin: 8px 0 0; padding: 0; }
.invited li { display: flex; align-items: center; gap: 8px; padding: 8px 0; }
.invited span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.pending-photo { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0; }
.pending-photo img { width: 56px; height: 56px; border-radius: 8px; object-fit: cover; }
.pending-photo span { flex: 1 1 calc(100% - 64px); min-width: 0; }
.pending-photo form { flex: 1; }
.pending-photo form button { margin: 0; }
#tabs { display: flex; gap: 8px; overflow-x: auto; padding: 4px 0 8px; }
.tab { flex: none; width: auto; margin: 0; min-height: 44px; padding: 4px 14px; background: transparent; color: var(--fg); border-color: var(--line); font-size: 14px; }
.tab[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
#album-tools { display: flex; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#album-tools button { width: auto; margin: 0; min-height: 44px; padding: 4px 14px; font-size: 14px; }
#toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#toolbar #tabs { padding: 0; max-width: 100%; }
#digest { display: block; margin: 16px 0; padding: 12px 16px; }
#digest label { margin: 0 0 4px; }
#digest .row { display: flex; gap: 8px; align-items: center; }
#digest input { flex: 1; min-width: 0; max-width: none; margin: 0; }
#digest button { flex: none; width: auto; margin: 0; }
#digest p { margin: 4px 0 0; }
figure > button.like, figure > button.star { display: none; }
button.like { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 400; }
svg.sprite { position: absolute; }
button.like svg { width: 16px; height: 16px; }
button.like[aria-pressed="true"] { color: var(--fg); }
button.like[aria-pressed="true"] svg { fill: currentColor; animation: like-pop 200ms ease-out; }
@keyframes like-pop { 50% { transform: scale(1.35); } }
@media (prefers-reduced-motion: reduce) { button.like[aria-pressed="true"] svg { animation: none; } }
button.star { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); }
button.star svg { width: 16px; height: 16px; }
button.star[aria-pressed="true"] { color: var(--fg); }
button.star[aria-pressed="true"] svg { fill: currentColor; }
#viewer .pill.star { color: var(--print-white); }
#highlight-note { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); margin: 0; padding: 8px 16px; border-radius: var(--radius-pill); background: var(--print-white); color: var(--ink); font-size: 14px; text-align: center; opacity: 0; pointer-events: none; transition: opacity 0.15s; z-index: 5; }
#highlight-note.show { opacity: 1; }
#viewer .pill[aria-pressed="true"] svg { fill: currentColor; }
#likers { margin: 0; padding: 0; list-style: none; font-size: 1rem; }
#likers li { padding: var(--space-sm) 0; }
#like-full .n { padding: 12px 4px; margin: -12px -4px; }
#viewer .pill.like { width: auto; min-width: 44px; padding: 0 12px; gap: var(--space-xs); color: var(--print-white); font-size: 14px; font-variant-numeric: tabular-nums; }
#comments-panel { position: fixed; inset: auto 0 0 0; z-index: 5; display: none; flex-direction: column; max-height: 70vh; max-height: 70dvh; padding: var(--space-md) 0 env(safe-area-inset-bottom); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised); box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.5); }
#comments-panel.open { display: flex; animation: sheet-up 220ms ease-out; touch-action: none; }
#comments-panel.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { #comments-panel.springing { transition: none; } }
#comments-panel #comments { touch-action: pan-y; }
#comments-scrim { position: fixed; inset: 0; z-index: 4; background: rgba(0, 0, 0, 0.6); }
#comments-scrim[hidden] { display: none; }
#comments-panel .panel-head { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--space-md) var(--space-sm); }
#comments-panel h2 { margin: 0; font-size: 1.0625rem; font-weight: 600; }
#comments-panel .panel-head button { width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: 50%; font-size: 24px; }
#comments { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-md); font-size: 14px; overflow-wrap: anywhere; }
#comments-btn-count { margin-left: 4px; font-size: 14px; font-variant-numeric: tabular-nums; }
#viewer #comments-btn { width: auto; min-width: 44px; padding: 0 12px; }
@media (min-width: 900px) {
  #viewer > div.col { flex-direction: row; }
  #comments-panel, #comments-panel.open { position: static; display: flex; flex: none; width: 22rem; max-height: none; border-radius: 0; box-shadow: none; animation: none; border-left: 1px solid var(--line); padding-top: calc(12px + env(safe-area-inset-top)); }
  #comments-scrim { display: none; }
  #comments-panel .panel-head button, #comments-btn { display: none !important; }
}
#comments .comment { display: grid; grid-template-columns: 32px 1fr auto; column-gap: var(--space-sm); align-items: start; padding: var(--space-sm) 0; }
#comments .avatar { grid-row: 1 / span 2; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: var(--body-raised); border: 1px solid var(--line-dark); color: var(--muted-dark); font-size: 0.8125rem; font-weight: 700; }
#comments p { grid-column: 2; grid-row: 1 / span 2; margin: 0; font-size: 1rem; line-height: 1.5; }
#comments .by { display: block; font-size: 1.0625rem; font-weight: 600; line-height: 1.3; }
#comments time { grid-column: 3; grid-row: 1; color: var(--muted-dark); font-size: 0.8125rem; line-height: 1.6; }
#comments button { grid-column: 2 / span 2; justify-self: start; width: auto; min-height: 44px; margin: 4px 0 0; padding: 0 10px; font-size: 12px; background: transparent; color: var(--muted-dark); border-color: var(--muted-dark); }
#viewer .who-box { flex: 1; min-width: 0; display: flex; flex-direction: column; }
#viewer #when { color: var(--muted-dark); font-size: 0.8125rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer #position { display: none; color: var(--muted-dark); font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
#viewer .pill .label { display: none; font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
#viewer .pill .n { order: 1; }
@media (min-width: 900px) {
  #viewer #position { display: block; }
  #viewer .pill:has(.label) { width: auto; padding: 0 16px; gap: var(--space-sm); }
  #viewer .pill .label { display: inline; order: 2; }
}
#comment-form { display: flex; gap: 8px; padding: var(--space-sm) var(--space-md); }
#comment-form input { flex: 1; min-width: 0; min-height: 44px; margin: 0; background: var(--body-raised); color: var(--print-white); border: 1px solid var(--muted-dark); }
#comment-form input::placeholder { color: var(--muted-dark); }
#comment-form #comment-chars { flex: none; align-self: center; font-size: 13px; color: var(--muted-dark); }
#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
#viewer a.pill { text-decoration: none; }
#viewer #delete { color: var(--void-red); border-color: var(--void-red); }
img { max-width: 100%; }
body.auth { display: flex; flex-direction: column; justify-content: center; min-height: 100vh; min-height: 100dvh; padding-bottom: 16px; max-width: 24rem; text-align: center; }
body.auth .wordmark { margin: 0; font-weight: 700; font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
body.auth form { text-align: left; border: 1px solid var(--line); border-radius: 16px; padding: 4px 16px 12px; margin: 16px 0; }
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; margin: 0 auto; max-width: var(--column); z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: normal; white-space: nowrap; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
#selectbar[hidden] { display: none; }
#selectbar span { flex-basis: 100%; text-align: center; font-weight: 700; font-size: 14px; }
#selectbar button { width: auto; min-height: 44px; margin: 0; padding: 8px 16px; }
#selectbar button.icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; }
#selectbar button.icon svg { width: 22px; height: 22px; }
#selectbar button.busy::after { content: ""; display: inline-block; width: 14px; height: 14px; margin-left: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
button[aria-busy="true"] { cursor: progress; }
button[aria-busy="true"] svg { display: none; }
button[aria-busy="true"]::before { content: ""; display: inline-block; flex: none; width: 14px; height: 14px; margin-right: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
button.icon[aria-busy="true"]::before, button.pill[aria-busy="true"]::before { margin-right: 0; }
@media (prefers-reduced-motion: reduce) { button[aria-busy="true"]::before { animation-duration: 2s; } }
body.switching #grid figure { opacity: 0.5; transition: opacity 150ms; }
body.switching #toolbar::after { content: ""; width: 16px; height: 16px; border: 2px solid var(--fg); border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { body.switching #toolbar::after { animation-duration: 2s; } }
.switch-row.saving::before { content: ""; order: 1; margin-left: auto; width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 0.7s linear infinite; }
.switch-row.saving input[role="switch"] { order: 2; opacity: 0.6; cursor: default; }
@media (prefers-reduced-motion: reduce) { .switch-row.saving::before { animation-duration: 2s; } }
@media (prefers-reduced-motion: reduce) { #selectbar button.busy::after { animation-duration: 2s; } }
#select-toggle { width: auto; min-height: 44px; margin: 0; padding: 0 12px; background: transparent; color: var(--fg); border: 1px solid var(--line); font-size: 14px; font-weight: 700; }
body.selecting #select-toggle { display: none; }
body.selecting #bar, body.event.selecting #bar { display: none; }
button.open { position: relative; }
.check { display: none; position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--print-white); background: rgba(0, 0, 0, 0.35); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4), 0 1px 4px rgba(0, 0, 0, 0.5); align-items: center; justify-content: center; color: var(--print-white); }
.check svg { display: none; width: 16px; height: 16px; }
body.selecting .check { display: flex; }
button.open[aria-pressed="true"] .check { background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); }
button.open[aria-pressed="true"] .check svg { display: block; }
button.open img { transition: transform 0.1s; }
button.open img.thumb:not(.loaded) { opacity: 0; }
button.open img.thumb.fade { transition: transform 0.1s, opacity 150ms ease-out; }
button.open[aria-pressed="true"] img { transform: scale(0.88); }
@media (prefers-reduced-motion: reduce) { button.open img, button.open img.thumb.fade { transition: none; } }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
@media (pointer: fine) {
  #grid button.open { cursor: zoom-in; }
  body.selecting #grid button.open { cursor: default; }
}
#grid button.open:focus-visible { outline-offset: -2px; }
#grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 2px; }
#viewer { max-width: 100vw; max-height: 100vh; max-height: 100dvh; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; color: var(--print-white); }
#viewer .col { position: relative; display: flex; flex-direction: column; height: 100%; }
#viewer .step { display: flex; align-items: center; justify-content: center; position: absolute; top: 50%; z-index: 1; width: 48px; height: 48px; margin: -24px 0 0; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: var(--counter-black); color: var(--print-white); font-size: 32px; line-height: 1; transition: opacity 180ms ease-out; }
#viewer .step[hidden], #viewer.bar-away .step { display: none; }
@media (pointer: coarse) {
  #viewer .step { width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); border: 0; opacity: 0; }
}
#prev { left: 4px; }
#next { right: 4px; }
#viewer-bar { position: absolute; left: 0; right: 0; bottom: 0; background: var(--counter-black); transition: opacity 180ms ease-out; }
#viewer-bar.away { opacity: 0; visibility: hidden; transition: opacity 180ms ease-out, visibility 0s 180ms; }
@media (min-width: 900px) {
  #viewer-bar { right: 22rem; }
  #viewer #next { right: calc(22rem + 4px); }
}
#viewer button:focus-visible, #viewer a:focus-visible { outline: 2px solid var(--print-white); outline-offset: 2px; }
#delete-sheet { position: fixed; inset: auto 0 0 0; margin: 0; max-width: none; width: 100%; padding: var(--space-md) var(--space-md) calc(var(--space-md) + env(safe-area-inset-bottom)); border: 0; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised); color: var(--print-white); animation: sheet-up 220ms ease-out; }
#delete-sheet::backdrop { background: rgba(0, 0, 0, 0.6); }
#delete-sheet button { width: 100%; min-height: 48px; margin: var(--space-sm) 0 0; border-radius: var(--radius-pill); }
#delete-sheet .danger { background: var(--counter-black); color: var(--void-red); border: 1px solid var(--void-red); }
@keyframes sheet-up { from { transform: translateY(100%); } }
@media (prefers-reduced-motion: reduce) { #delete-sheet { animation: none; } #viewer-bar { transition: none; } }
#viewer .round { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: 12px; z-index: 1; width: 44px; height: 44px; padding: 0; margin: 0; border-radius: 50%; border: 0; background: rgba(0, 0, 0, 0.6); color: var(--print-white); font-size: 28px; line-height: 1; }
#viewer .info { overflow-wrap: normal; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); }
#viewer #who { flex: 1; font-weight: 700; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer .actions { flex: none; display: flex; gap: 4px; align-items: center; }
@media (max-width: 899px) {
  #viewer .info { flex-wrap: wrap; }
  #viewer .who-box { flex-basis: 100%; }
  #viewer .actions { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-end; }
}
#viewer .pill { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--print-white); }
#viewer .pill svg { width: 22px; height: 22px; }
#viewer .pill.busy { opacity: 0.5; cursor: progress; }
button.open, #viewer .pill, .settings-group .setting-row { -webkit-tap-highlight-color: transparent; }
button.open:active img { filter: brightness(0.8); }
#viewer .pill:active { background: var(--line); }
.settings-group .setting-row:active { background: var(--line); }
#viewer { background: color-mix(in srgb, var(--counter-black) calc(var(--fade, 1) * 100%), transparent); }
#viewer::backdrop { background: transparent; }
#flyer { position: fixed; margin: 0; padding: 0; max-width: none; object-fit: cover; transform-origin: center; pointer-events: none; }
#viewer.flying #slide-full { opacity: 0; }
#stage { flex: 1; min-height: 0; display: flex; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; scrollbar-width: none; touch-action: pan-x; overscroll-behavior: contain; }
#stage::-webkit-scrollbar { display: none; }
#stage.zoomed { overflow-x: hidden; touch-action: none; }
#stage .slide { flex: 0 0 100%; min-width: 0; display: flex; scroll-snap-align: center; scroll-snap-stop: always; }
#stage .slide[hidden] { display: none; }
#stage img { flex: 1; min-width: 0; object-fit: contain; width: 100%; }
#stage img:not([src]) { visibility: hidden; }
#stage #slide-full { position: relative; }
#stage #full { position: relative; transform-origin: center; }
#stage #placeholder { position: absolute; inset: 0; height: 100%; filter: blur(8px); }
#stage #slide-full { container-type: size; }
#stage #placeholder.sized { inset: 0; margin: auto; flex: none; height: auto; width: min(100cqw, calc(100cqh * var(--ar-num))); aspect-ratio: var(--ar); object-fit: fill; }
#stage #slide-full:not(.loading) #placeholder { display: none; }
#stage #full { opacity: 1; }
#stage .loading #full { opacity: 0; }
#top { position: sticky; top: 0; z-index: 1; margin: 0 -16px 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; background: color-mix(in srgb, var(--bg) 80%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
.appbar { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; margin: -16px -16px 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; background: color-mix(in srgb, var(--bg) 80%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
.appbar h1 { flex: 1; min-width: 0; margin: 0; font-size: 20px; line-height: 1.3; overflow-wrap: normal; word-break: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.appbar .back { justify-content: center; flex: none; width: 44px; margin-left: -12px; border-radius: 50%; color: var(--fg); }
.appbar .back svg { width: 24px; height: 24px; }
.appbar form { margin: 0; }
.appbar button { width: auto; min-height: 44px; margin: 0; padding: 0 8px; border: 0; font-size: 14px; }
#top { display: flex; align-items: center; gap: 8px; }
#top .title { flex: 1; min-width: 0; }
#top h1 { margin: 0; font-size: 20px; line-height: 1.3; overflow-wrap: normal; }
#top .actions { display: flex; align-items: center; gap: 4px; flex: none; }
#top .actions a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 8px; font-size: 14px; font-weight: 700; color: var(--fg); text-decoration: none; }
#count { margin: 0; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
#bar { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: calc(100vw - 32px); z-index: 2; }
#upload-announce { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#status { margin: 0; padding: 8px 16px; border-radius: 999px; background: var(--bg); border: 1px solid var(--line); color: var(--fg); font-variant-numeric: tabular-nums; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
dialog.sheet { position: fixed; inset: auto 0 0 0; margin: 0 auto; max-width: var(--column); width: 100%; padding: var(--space-lg) var(--space-md) calc(var(--space-lg) + env(safe-area-inset-bottom)); border: 0; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--raised); color: var(--fg); box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.5); animation: sheet-up 220ms ease-out; max-height: calc(100dvh - 32px); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
dialog.sheet::backdrop { background: rgba(0, 0, 0, 0.6); }
.section-label, dialog.sheet h2.section-label { margin: 0 0 var(--space-sm); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
dialog.sheet h2 { margin: 0 0 var(--space-sm); font-size: 1.0625rem; font-weight: 600; line-height: 1.3; }
dialog.sheet .hint { margin: 0; color: var(--muted); }
dialog.sheet .sheet-header { margin-bottom: var(--space-sm); display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); }
dialog.sheet .sheet-header h2 { margin: 0; }
dialog.sheet .hint, dialog.sheet .note, dialog.sheet .new-sheet-hint { font-size: 0.875rem; }
dialog.sheet button.sheet-close { display: flex; align-items: center; justify-content: center; width: 44px; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: var(--radius-pill); background: transparent; border-color: transparent; color: var(--fg); font-size: 1.5rem; line-height: 1; }
dialog.sheet button.text { width: auto; min-width: 44px; margin: 0; padding: 0 var(--space-sm); background: transparent; border-color: transparent; color: var(--fg); }
dialog.sheet .error, dialog.sheet .failed-msg { margin: var(--space-sm) 0 0; color: var(--danger-text); }
dialog.sheet input:not([type="checkbox"]) { height: 48px; padding: 0 var(--space-md); border-radius: var(--radius-control); background: var(--raised); color: var(--fg); border: 1px solid var(--line); }
dialog.sheet input:focus { border-color: var(--wrapper-cobalt); }
dialog.sheet button { width: 100%; min-height: 48px; margin: var(--space-sm) 0 0; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
dialog.sheet button:not(.sheet-close, .text, .secondary, .danger):active { background: var(--wrapper-cobalt-deep); border-color: var(--wrapper-cobalt-deep) }
dialog.sheet button.secondary { background: transparent; color: var(--fg); border-color: var(--line); }
dialog.sheet button.secondary:active { background: color-mix(in srgb, var(--fg) 10%, transparent) }
dialog.sheet button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
#unsent-img { display: block; width: 100%; max-height: 50vh; object-fit: contain; border-radius: var(--radius-control); }
#unsent-reason { margin: var(--space-sm) 0 0; color: var(--fg); }
#unsent-reason.failed { color: var(--danger-text); }
.uploading { position: relative; min-width: 0; }
.uploading button.local { display: block; width: 100%; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 0; background: none; }
.uploading img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.uploading button.local { background: var(--line); aspect-ratio: 1; }
.uploading .filename { display: none; position: absolute; inset: 0; padding: 8px 36px 8px 8px; box-sizing: border-box; align-items: center; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; overflow: hidden; text-align: left; }
.uploading.no-preview img { display: none; }
.uploading.no-preview .filename { display: flex; }
.uploading .cloud { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border-radius: 50%; background: rgba(0, 0, 0, 0.6); pointer-events: none; }
.uploading .cloud svg { display: block; width: 28px; height: 28px; fill: none; stroke: var(--print-white); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.uploading .cloud .ring { transform: rotate(-90deg); transform-origin: 14px 14px; stroke: var(--flash-yellow); stroke-width: 2; }
.uploading .cloud .slash { display: none; }
.uploading[data-state="failed"] .cloud { background: var(--void-red); }
.uploading[data-state="failed"] .cloud .slash { display: block; }
.uploading[data-state="failed"] .cloud .ring { display: none; }
#status button { width: auto; min-height: 0; margin: 0; padding: 0; background: none; border: 0; color: inherit; font: inherit; text-decoration: underline; }
figure.arrived { animation: arrive 200ms ease-out; }
@keyframes arrive { from { opacity: 0.5; } }
figure.revealing { animation: reveal-in 400ms ease-out backwards; animation-delay: var(--reveal-delay, 0ms); }
@keyframes reveal-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { figure.revealing { animation: none; } }
dialog.sheet.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { dialog.sheet.springing { transition: none; } }
@media (prefers-reduced-motion: reduce) { dialog.sheet, figure.arrived { animation: none; } }
#add { width: 56px; height: 56px; min-height: 56px; padding: 0; margin: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#add svg { width: 28px; height: 28px; }
body.event { max-width: none; padding: 0 0 calc(120px + env(safe-area-inset-bottom)); }
body.event a { color: var(--fg); }
#skip-link { position: absolute; left: -9999px; top: 0; }
#skip-link:focus-visible { left: var(--space-sm); top: var(--space-sm); z-index: 100; padding: 0 var(--space-md); background: var(--bg); color: var(--fg); border-radius: 999px; outline: 2px solid var(--fg); outline-offset: 2px; }
.phone #top, body.event #top { --pad: max(var(--space-md), calc((100% - var(--photos)) / 2)); display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: var(--space-sm); margin: 0; padding: calc(12px + env(safe-area-inset-top)) var(--pad) var(--space-sm); background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); -webkit-backdrop-filter: none; backdrop-filter: none; }
.phone #top h1, body.event #top h1 { margin: 0; font: 800 1.375rem/1.1 var(--font-wrapper); letter-spacing: 0.02em; text-transform: uppercase; min-width: 0; overflow-wrap: normal; word-break: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
#counter { justify-self: end; min-width: 4ch; box-sizing: content-box; text-align: right; padding: 6px 10px; border-radius: var(--radius-counter); background: var(--counter-black); color: var(--flash-yellow); font: 700 1.125rem/1 var(--font-counter); font-variant-numeric: tabular-nums; }
#dateline { grid-column: 1 / -1; margin: var(--space-xs) 0 0; color: var(--print-white); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
#days-left.soon { display: inline; width: auto; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--flash-yellow); font: inherit; letter-spacing: inherit; text-transform: inherit; text-decoration: underline; }
#download-sheet a.button { display: flex; align-items: center; justify-content: center; min-height: 48px; margin-top: var(--space-md); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); text-decoration: none; font-weight: 700; }
#download-sheet .hint + .hint { margin-top: var(--space-sm); }
#expiry-sheet a.button { display: flex; align-items: center; justify-content: center; min-height: 48px; margin-top: var(--space-md); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); text-decoration: none; font-weight: 700; }
body.event #top h1.long { font-size: 1.125rem; }
body.event #top.compact h1 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; line-clamp: 1; overflow: hidden; }
.phone #dateline, body.event #dateline { grid-column: 1; grid-row: 2; }
body.event .tab, body.event #top .actions { user-select: none; -webkit-user-select: none; }
.phone #top, body.event #top { z-index: 3; }
body.event #top .actions { position: fixed; left: 0; right: 0; bottom: calc(var(--space-md) + env(safe-area-inset-bottom)); height: 72px; display: flex; align-items: center; padding: 0 var(--space-md); pointer-events: none; }
body.event.selecting #top .actions { display: none; }
body.event #top .actions > * { pointer-events: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; width: auto; min-width: 72px; min-height: 72px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--fg); text-decoration: none; font: 700 0.75rem/1 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
body.event #top .actions > [hidden] { display: none; }
body.event #top .actions > :focus-visible { outline-color: var(--fg); }
body.event #top #download-all { margin-left: auto; }
body.event .action-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--radius-pill); border: 1px solid var(--line); }
body.event .action-icon svg { width: 20px; height: 20px; }
body.event #me-initial { border-color: transparent; background: var(--wrapper-cobalt); color: var(--print-white); font: 800 1.125rem/1 var(--font-wrapper); }
body.event #me:not([aria-label]) #me-initial { border: 1px dashed var(--muted); background: transparent; color: var(--fg); }
body.event #me { position: relative; }
body.event #me-count { position: absolute; top: 2px; right: 6px; min-width: 20px; padding: 2px 6px; border-radius: var(--radius-pill); background: var(--bg); border: 1px solid var(--line); color: var(--muted); font: 700 0.6875rem/1 var(--font-wrapper); letter-spacing: 0; text-align: center; }
body.event #me-count[hidden] { display: none; }
body.event .action-label { max-width: 6rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (min-width: 900px) {
  body.event #top .actions { position: static; grid-column: 2; grid-row: 2; height: auto; padding: 0; gap: var(--space-sm); justify-content: flex-end; pointer-events: auto; }
  body.event #top .actions > * { flex-direction: row; gap: var(--space-sm); min-width: 0; min-height: 44px; padding: 0 var(--space-md) 0 var(--space-sm); border: 1px solid rgb(244 245 247 / 0.55); border-radius: var(--radius-pill); color: var(--print-white); font-size: 0.8125rem; }
  body.event #top #download-all { margin-left: 0; }
  body.event #top .actions > :focus-visible { outline-color: var(--print-white); }
  body.event #download-all .action-icon { width: auto; height: auto; border: 0; }
  body.event #top #me { order: 1; padding-left: 6px; border-color: transparent; background: var(--wrapper-cobalt-deep); }
  body.event #me-count { position: static; min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; opacity: 0.75; }
  body.event #me-count::before { content: "· "; }
  body.event #me .action-icon { width: 32px; height: 32px; font-size: 1rem; }
  body.event #me #me-initial { background: var(--print-white); color: var(--wrapper-cobalt); }
  body.event #me:not([aria-label]) #me-initial { border-color: var(--print-white); background: transparent; color: var(--print-white); }
  body.event #top.compact .actions { display: none; }
}
body.event #admin-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: var(--space-md); padding: 0 max(var(--space-md), calc((100% - var(--photos)) / 2)); padding-top: env(safe-area-inset-top); background: var(--wrapper-cobalt-deep); color: var(--print-white); font-size: 0.8125rem; }
body.event #admin-bar a { display: inline-flex; align-items: center; min-height: 44px; color: var(--print-white); font-weight: 700; }
body.event #admin-bar span { opacity: 0.85; }
@media (max-width: 479px) { body.event #admin-bar span { display: none; } }
body.event #new-photos:not([hidden]) { display: block; width: auto; margin: var(--space-sm) auto; }
.phone #top, body.event #top { transition: padding 150ms ease-out; }
body.event #top.compact { padding-top: calc(var(--space-sm) + env(safe-area-inset-top)); }
body.event #top.compact h1 { -webkit-line-clamp: 1; line-clamp: 1; font-size: 1.125rem; }
body.event #top.compact #dateline { display: none; }
@media (prefers-reduced-motion: reduce) { body.event #top { transition: none; } }
body.event #top :focus-visible { outline: 2px solid var(--print-white); outline-offset: 2px; }
body.event > :is(#toolbar, #chips, #digest, #empty, #highlights-note) { margin-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); width: auto; }
body.event > .event-cover { display: block; width: 100%; max-width: 75rem; margin: 0 auto; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 0; background: var(--line); }
@media (min-width: 601px) { body.event > .event-cover { max-height: 40vh; } }
@media (min-width: 900px) { body.event > .event-cover { aspect-ratio: 21 / 9; } }
.phone #toolbar, body.event #toolbar { flex-wrap: nowrap; overflow: visible; padding: var(--space-xs) 0 0; margin-block: 0; }
.phone #toolbar > *, body.event #toolbar > * { flex: none; }
body.event #toolbar #tabs[hidden] { display: none; }
.phone #toolbar #tabs, body.event #toolbar #tabs { flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; padding-inline-end: var(--space-lg); mask-image: linear-gradient(to right, #000 calc(100% - var(--space-lg)), transparent); }
body.event #filter-btn { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: transparent; color: var(--fg); border: 1px solid var(--line); }
body.event #filter-btn svg { width: 22px; height: 22px; }
body.event #filter-btn[hidden], .needs-photos[hidden] { display: none; }
#chips { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
#chips:has(.chip) { padding-top: var(--space-sm); }
body.event .chip { width: auto; min-height: 36px; margin: 0; padding: 0 var(--space-md); background: var(--print-white); color: var(--ink); border-color: var(--print-white); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
dialog.sheet fieldset { margin: 0 0 var(--space-md); padding: 0; border: 0; }
dialog.sheet legend { padding: 0; margin-bottom: var(--space-xs); color: var(--fg); font: inherit; }
dialog.sheet legend.visually-hidden { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
dialog.sheet label.choice { display: flex; align-items: center; gap: var(--space-sm); min-height: 48px; margin: 0; }
dialog.sheet .choice-count { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
dialog.sheet #album-tools button { width: 100%; min-height: 48px; margin: var(--space-sm) 0 0; font-size: inherit; }
dialog.sheet input[type="radio"] { width: 20px; height: 20px; padding: 0; margin: 0; accent-color: var(--wrapper-cobalt); }
dialog.sheet #album-tools { display: flex; flex-direction: column; }
#album-pick-list { list-style: none; margin: 0; padding: 0; }
#album-pick-list button { text-align: left; }
#album-pick-list button[aria-pressed="true"] { border-color: var(--wrapper-cobalt); font-weight: 700; }
.phone .tab, body.event .tab, body.host .tabs a { min-height: 44px; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.phone .tab[aria-pressed="true"], body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current] { background: var(--print-white); color: var(--ink); }
@media (prefers-color-scheme: light) { body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current], .phone .tab[aria-pressed="true"] { background: var(--ink); color: var(--print-white); } }
.phone #roll, body.event #roll { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin-inline: max(0px, calc((100% - var(--photos)) / 2)); }
@media (min-width: 600px) { body.event #roll { grid-template-columns: repeat(4, 1fr); } }
@media (min-width: 900px) { body.event #roll { grid-template-columns: repeat(5, 1fr); } }
@media (min-width: 1200px) { body.event #roll { grid-template-columns: repeat(6, 1fr); } }
.phone #grid, body.event #grid { display: contents; }
.welcome { grid-column: span 2; grid-row: span 2; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-sm); min-width: 0; margin: 0; padding: var(--space-md); background: var(--wrapper-cobalt); color: var(--print-white); overflow-wrap: anywhere; }
.welcome.long { grid-column: 1 / -1; grid-row: auto; }
.welcome.filtered { display: none; }
.welcome h2 { margin: 0; color: rgb(244 245 247 / 0.9); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.welcome p { margin: 0; max-width: 40ch; font-size: 0.9375rem; font-weight: 500; line-height: 1.35; }
.welcome button { width: auto; min-height: 44px; margin: auto 0 0; padding: 0 var(--space-md); border: 1px solid rgb(244 245 247 / 0.7); border-radius: var(--radius-pill); background: transparent; color: var(--print-white); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.welcome button:focus-visible { outline: 2px solid var(--print-white); outline-offset: 2px; }
@media (min-width: 900px) { .welcome { padding: var(--space-lg); } .welcome p { font-size: 1.1875rem; } }
.phone #grid figure, body.event #grid figure { min-width: 0; background: var(--line); aspect-ratio: 1; content-visibility: auto; contain-intrinsic-size: auto 120px; }
.day-divider { grid-column: 1 / -1; margin: var(--space-md) var(--space-sm) var(--space-xs); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.day-divider[hidden] { display: none; }

@media (prefers-reduced-motion: reduce) { ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; } }
html.welcome-dismissed .welcome { display: none; }
body.event #empty, body.event #empty-mine { position: fixed; left: 0; right: 0; bottom: calc(112px + env(safe-area-inset-bottom)); margin: 0; text-align: center; color: var(--muted); pointer-events: none; }
body.event div#empty { top: 55%; bottom: auto; transform: translateY(-50%); padding: 0 var(--space-lg); }
body.event #empty h2 { margin: 0 0 var(--space-xs); color: var(--fg); font-size: 1.5rem; }
body.event #empty p { margin: 0; }
body.event #empty button { pointer-events: auto; }
body.event #roll:has(.uploading) ~ #empty { display: none; }
body.event #roll:has(.uploading) ~ #empty-mine { display: none; }
body.event #empty.to-shutter::after, body.event #empty-mine::after { content: "↓"; display: block; font-size: 1.5rem; line-height: 1; margin-top: var(--space-xs); }
body.event #empty[hidden], body.event #empty-mine[hidden] { display: none; }
.phone #bar, body.event #bar { left: 0; right: 0; bottom: 0; max-width: none; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: var(--space-sm); padding: var(--space-md) var(--space-md) calc(var(--space-md) + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
@media (min-width: 900px) { body.event #bar { left: auto; right: max(var(--space-lg), calc(50% - var(--photos) / 2 + var(--space-lg))); bottom: calc(var(--space-lg) + env(safe-area-inset-bottom)); display: block; padding: 0; background: transparent; border-top: 0; } }
.phone #add, body.event #add { grid-column: 2; grid-row: 1; width: 72px; height: 72px; min-height: 72px; border: 4px solid var(--body-black); background: var(--flash-yellow); color: var(--ink); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5); transition: transform 0.1s, filter 0.1s; }
body.event #add:active { transform: scale(0.94); filter: brightness(0.85); }
body.event #add:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.phone #add svg, body.event #add svg { width: 32px; height: 32px; }
body.event #progress { position: absolute; left: var(--space-md); right: var(--space-md); bottom: 100%; display: flex; flex-direction: column; align-items: center; gap: var(--space-sm); padding-bottom: var(--space-sm); pointer-events: none; }
@media (min-width: 900px) { body.event #progress { left: auto; right: 0; align-items: flex-end; width: max-content; max-width: calc(100vw - 48px); } }
body.event #progress > * { pointer-events: auto; }
#flash { position: fixed; inset: 0; z-index: 4; background: var(--print-white); opacity: 0; pointer-events: none; }
#flash.on { opacity: 0.4; }
#shutter-hint { display: none; position: absolute; bottom: calc(100% + var(--space-sm)); left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); margin: 0; padding: var(--space-sm) var(--space-md); border-radius: var(--radius-pill); background: var(--print-white); color: var(--ink); font-size: 14px; font-weight: 600; text-align: center; pointer-events: none; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#shutter-hint.shown { display: block; }
@media (min-width: 900px) { body.event #shutter-hint { left: auto; right: 0; transform: none; } }
#toast { position: fixed; z-index: 5; inset: auto auto calc(112px + env(safe-area-inset-bottom)) 50%; transform: translateX(-50%); max-width: calc(100vw - 32px); width: max-content; margin: 0; border: 0; overflow: visible; padding: var(--space-sm) var(--space-md); border-radius: var(--radius-pill); background: var(--print-white); color: var(--ink); font-size: 14px; font-weight: 600; text-align: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); animation: toast-in 0.2s ease-out; }
@keyframes toast-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { #toast { animation: none; } }
@media (prefers-reduced-motion: reduce) { body.event #add { transition: none; } body.event #add:active { transform: none; } }
body.landing { --pad: max(var(--space-md), calc((100% - 60rem) / 2 + var(--space-md))); max-width: none; padding: 0; }
body.landing > footer, .landing main > :not(.closing) { margin-inline: var(--pad); }
.landing .band { padding: calc(var(--space-md) + env(safe-area-inset-top)) var(--pad) var(--space-xl); background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); }
.landing .brand { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); }
.landing .brand strong { font: 800 1.375rem/1.1 var(--font-wrapper); letter-spacing: 0.02em; text-transform: uppercase; }
.landing .brand a { display: inline-flex; align-items: center; min-height: 44px; color: var(--print-white); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; text-decoration: none; }
.landing .brand a:focus-visible { outline: 2px solid var(--print-white); outline-offset: 2px; }
.landing .band h1 { font: 800 3rem/0.95 var(--font-wrapper); letter-spacing: 0.01em; text-transform: uppercase; overflow-wrap: normal; word-break: normal; hyphens: none; }
@media (max-width: 22rem) { .landing .band h1 { font-size: 2.5rem; } }
@media (min-width: 56.25rem) { .landing .band h1 { font-size: 4.5rem; } }
.landing .band a.cta { background: var(--print-white); border-color: var(--print-white); color: var(--ink); }
.landing .band a.cta.ghost { background: transparent; color: var(--print-white); }
.landing .band a.cta:hover { background: color-mix(in srgb, var(--print-white) 85%, var(--wrapper-cobalt)); }
.landing .band a.cta.ghost:hover { background: color-mix(in srgb, var(--print-white) 15%, transparent); }
.landing .band a.cta:focus-visible { outline-color: var(--print-white); }
.landing ::selection { background: var(--wrapper-cobalt); color: var(--print-white); }
.landing h1 { font-size: 2.25rem; line-height: 1.08; letter-spacing: -0.02em; margin: var(--space-lg) 0 var(--space-md); text-wrap: balance; }
.landing h2 { font-size: 1.5rem; line-height: 1.2; letter-spacing: -0.01em; margin: 0 0 var(--space-md); text-wrap: balance; }
.landing h3 { font-size: 1.0625rem; font-weight: 600; line-height: 1.3; margin: 0; }
.landing .lead { font-size: 1.125rem; margin: 0 0 var(--space-lg); max-width: 34rem; }
.landing .ctas { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
a.cta { display: inline-flex; justify-content: center; align-items: center; min-height: 48px; padding: 0 24px; border: 1px solid var(--wrapper-cobalt); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; transition: background 0.15s; }
a.cta:hover { background: var(--wrapper-cobalt-deep); border-color: var(--wrapper-cobalt-deep); }
.landing a.cta.ghost { background: transparent; color: var(--link); }
.landing a.cta.ghost:hover { background: color-mix(in srgb, var(--wrapper-cobalt) 18%, transparent); }
.landing .promise { margin: var(--space-lg) 0 0; max-width: 34rem; font-size: 1rem; line-height: 1.5; }
.landing .promise.keep { margin-top: var(--space-xs, 0.25rem); }
.phone { display: block; width: 15rem; margin: var(--space-xl) auto 0; border: 8px solid var(--line); border-radius: 36px; background: var(--bg); color: inherit; text-decoration: none; transition: transform 0.2s ease-out, border-color 0.2s; }
.scan { display: none; }
@media (min-width: 900px) {
  .phone-row { display: flex; align-items: center; justify-content: center; gap: var(--space-xl); }
  .phone-row .phone { margin-inline: 0; }
  .scan { display: flex; flex-direction: column; align-items: center; gap: var(--space-sm); width: 9rem; color: var(--muted); text-align: center; text-decoration: none; font-size: 0.875rem; }
  .scan-qr { width: 100%; line-height: 0; background: #fff; padding: 4px; }
  .scan-qr svg { width: 100%; height: auto; }
}
.hero-tabs { display: flex; justify-content: center; gap: var(--space-xs, 0.25rem); margin-top: var(--space-md); }
.hero-tabs[hidden] { display: none; }
.hero-tabs button { min-height: 44px; padding: 0 var(--space-md); border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.hero-tabs button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.phone:hover { transform: translateY(-4px); border-color: color-mix(in srgb, var(--wrapper-cobalt) 60%, var(--line)); }
.phone:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
.screen { position: relative; border-radius: 28px; overflow: hidden; background: var(--body-black); }
.phone .frame { position: relative; width: 22.5rem; height: 36rem; overflow: hidden; zoom: 0.6222; pointer-events: none; }
.phone #top { position: static; }
.phone #bar { position: absolute; }
.phone #grid figure img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.landing section { margin-top: 56px; }
.landing section.fade { opacity: 0; transform: translateY(12px); }
.landing section.fade.shown { opacity: 1; transform: none; transition: opacity 300ms ease-out, transform 300ms ease-out; }
.landing .steps { display: grid; gap: var(--space-xl); margin: 0; padding: 0; list-style: none; justify-items: center; }
.landing .steps li { display: grid; gap: var(--space-md); justify-items: center; width: 100%; max-width: 13rem; text-align: center; }
.landing .steps p { margin: 0; color: var(--muted); }
.mini { position: relative; display: flex; flex-direction: column; justify-content: flex-end; width: 100%; aspect-ratio: 9 / 16; border: 6px solid var(--line); border-radius: 24px; background: var(--body-black); overflow: hidden; color: var(--print-white); font: 700 0.75rem/1.2 var(--font-wrapper); text-align: left; }
.mini-band { position: absolute; top: 0; left: 0; right: 0; padding: var(--space-sm); background: var(--wrapper-cobalt); border-bottom: 2px solid var(--wrapper-cobalt-deep); letter-spacing: 0.04em; text-transform: uppercase; }
.mini-grid { position: absolute; top: 2.25rem; left: 0; right: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.mini-grid img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.mini-grid .landed { outline: 3px solid var(--flash-yellow); outline-offset: -3px; }
.mini-dim { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.55); }
.mini-sheet { position: relative; display: grid; gap: var(--space-sm); padding: var(--space-md) var(--space-sm); background: var(--bg); color: var(--fg); border-top: 1px solid var(--line); }
.mini-field { padding: var(--space-sm); border: 2px solid var(--wrapper-cobalt); border-radius: 8px; font-weight: 600; }
.mini-btn { padding: var(--space-sm); border-radius: var(--radius-pill); background: var(--wrapper-cobalt); color: var(--print-white); text-align: center; text-transform: uppercase; letter-spacing: 0.06em; }
.mini-option { padding: var(--space-sm); border-top: 1px solid var(--line); font-weight: 600; }
.mini-shutter { position: relative; align-self: center; width: 2.5rem; height: 2.5rem; margin: var(--space-sm); border: 3px solid var(--body-black); border-radius: 50%; background: var(--flash-yellow); }
.landing .feature-rows { display: grid; gap: var(--space-xl); margin: 0; padding: 0; list-style: none; }
.landing .feature-row { display: grid; gap: var(--space-md); align-items: center; }
.landing .feature-row p { margin: var(--space-xs) 0 0; color: var(--muted); max-width: 30rem; }
.landing .more { margin: var(--space-xl) 0 0; color: var(--muted); max-width: 40rem; }
.mini.wide { aspect-ratio: 16 / 10; justify-content: center; }
.mini-slide { position: absolute; inset: 0; }
.mini-slide img { display: block; width: 100%; height: 100%; object-fit: cover; }
.mini-slide-corner { position: absolute; right: var(--space-sm); bottom: var(--space-sm); display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-xs) var(--space-sm); background: var(--body-black); }
.mini-qr { display: block; width: 2.5rem; height: 2.5rem; background: repeating-conic-gradient(var(--print-white) 0 25%, var(--body-black) 0 50%) 0 0 / 0.625rem 0.625rem; border: 3px solid var(--print-white); }
.mini-tent { position: absolute; inset: var(--space-md) 20%; display: grid; place-items: center; gap: var(--space-xs); padding: var(--space-sm); background: var(--print-white); color: var(--ink); text-align: center; }
.mini-tent .mini-qr { border-color: var(--print-white); }
.mini-notes { position: absolute; top: 2.25rem; left: 0; right: 0; display: grid; gap: var(--space-sm); padding: var(--space-sm); }
.mini-notes p { display: flex; align-items: center; gap: var(--space-sm); margin: 0; padding: var(--space-sm); background: var(--bg); color: var(--fg); border-radius: 8px; font-weight: 600; }
.mini-voice { width: 4rem; height: 0.5rem; border-radius: var(--radius-pill); background: var(--wrapper-cobalt); }
.mini-lock { position: absolute; inset: 0; display: grid; place-items: center; padding: var(--space-md); text-align: center; text-transform: uppercase; letter-spacing: 0.06em; }
.landing .slide-frame { position: relative; display: block; max-width: 40rem; aspect-ratio: 16 / 9; margin: 0 auto; border: 6px solid var(--line); border-radius: 8px; background: var(--body-black); overflow: hidden; }
.landing .slide-frame img { display: block; width: 100%; height: 100%; object-fit: contain; }
.landing .slide-corner { position: absolute; left: var(--space-sm); bottom: var(--space-sm); display: flex; align-items: center; gap: var(--space-sm); max-width: 70%; padding: var(--space-xs) var(--space-sm); background: var(--body-black); color: var(--print-white); border-left: 4px solid var(--wrapper-cobalt); font: 800 0.625rem/1.1 var(--font-wrapper); text-transform: uppercase; }
.landing .slide-qr { flex: none; width: 3rem; line-height: 0; background: #fff; padding: 3px; }
.landing .slide-qr svg { width: 100%; height: auto; }
.landing .slide-note { margin: var(--space-md) auto 0; max-width: 40rem; color: var(--muted); }
.landing .tent { container-type: inline-size; display: flex; align-items: center; gap: 4cqw; max-width: 24rem; margin: 0 auto; padding: var(--space-md); background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); }
.landing .tent-qr { flex: none; width: 34%; line-height: 0; }
.landing .tent-qr svg { width: 100%; height: auto; }
.landing .tent-text { flex: 1; min-width: 0; }
.landing .tent h3 { margin: 0; color: var(--wrapper-cobalt); font: 800 1.125rem/1.1 var(--font-wrapper); text-wrap: balance; }
.landing .tent p { margin: var(--space-xs) 0 0; font-size: 0.75rem; }
.landing .tent .tent-how { font-weight: 700; }
.landing .tent .tent-url { font: 700 0.625rem/1.3 var(--font-counter); overflow-wrap: anywhere; }
.landing .tent .tent-url span { display: block; font: 400 0.625rem/1.3 system-ui, sans-serif; }
.landing .print-note { margin: var(--space-lg) auto 0; max-width: 24rem; color: var(--muted); }
.landing .trips-note { margin: 0; max-width: 40rem; color: var(--muted); }
.landing .chat-points { display: grid; gap: var(--space-md); margin: 0; padding: 0; list-style: none; max-width: 40rem; color: var(--muted); }
.landing .faq details { border-top: 1px solid var(--line); }
.landing .faq details:last-child { border-bottom: 1px solid var(--line); }
.landing .faq summary { display: flex; justify-content: space-between; gap: var(--space-md); min-height: 56px; font-weight: 600; cursor: pointer; list-style: none; }
.landing .faq summary::-webkit-details-marker { display: none; }
.landing .faq summary::after { content: ""; flex: none; width: 8px; height: 8px; margin-right: 4px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted); transform: rotate(45deg); transition: transform 0.15s; }
.landing .faq details[open] summary::after { transform: rotate(-135deg); }
.landing .faq summary:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .faq p { margin: 0 0 var(--space-md); color: var(--muted); max-width: 40rem; }
.landing .closing { padding: 40px var(--pad); background: var(--wrapper-cobalt); color: var(--print-white); border-top: 3px solid var(--wrapper-cobalt-deep); }
.landing .closing h2 { font: 800 1.75rem/1.1 var(--font-wrapper); letter-spacing: 0.02em; text-transform: uppercase; max-width: 30rem; }
.landing .closing a.cta { background: var(--print-white); border-color: var(--print-white); color: var(--ink); }
.landing .closing a.cta.ghost { background: transparent; color: var(--print-white); }
.landing .closing a.cta:focus-visible { outline-color: var(--print-white); }
.landing footer { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-sm) var(--space-md); padding: var(--space-lg) 0 calc(var(--space-lg) + env(safe-area-inset-bottom)); color: var(--muted); font-size: 0.875rem; }
.landing footer a { color: inherit; text-decoration: underline; }
.sticky-bar { display: none; }
@media (max-width: 37.4375rem) {
  .sticky-bar:not([hidden]) { position: fixed; left: 0; right: 0; bottom: 0; z-index: 4; display: flex; gap: var(--space-sm); padding: var(--space-sm) var(--space-md) calc(var(--space-sm) + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
  .sticky-bar a.cta { flex: 1; padding: 0 var(--space-sm); white-space: nowrap; }
}
@media (prefers-reduced-motion: reduce) { .phone, a.cta { transition: none; } .phone:hover { transform: none; } }
@media (min-width: 48rem) {
  .landing h1 { font-size: 3.25rem; margin-top: 0; }
  .phone { width: 18rem; margin: 0; }
  .phone .frame { zoom: 0.7556; }
  .landing section { margin-top: 88px; }
  .landing .steps { grid-template-columns: repeat(3, 1fr); align-items: start; }
  .landing .feature-row { grid-template-columns: 1fr 1fr; gap: 56px; }
  .landing .feature-row:nth-child(even) .mini { order: 2; }
  .landing .closing { padding-block: 64px; }
  .landing .closing h2 { font-size: 2.25rem; }
}
body.host { --pad: max(var(--space-md), calc((100% - var(--column)) / 2 + var(--space-md))); max-width: none; padding: 0 0 calc(96px + env(safe-area-inset-bottom)); }
body.host > :not(.appbar, dialog, .fab, script) { margin-inline: var(--pad); }
body.host a { color: var(--link); }
body.host .appbar { position: static; display: grid; grid-template-columns: auto 1fr auto; align-items: center; column-gap: var(--space-sm); margin: 0 0 var(--space-md); padding: calc(var(--space-md) + env(safe-area-inset-top)) var(--pad) var(--space-md); background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); -webkit-backdrop-filter: none; backdrop-filter: none; }
body.host .appbar h1 { grid-column: 2; margin: 0; font: 800 1.375rem/1.1 var(--font-wrapper); letter-spacing: 0.02em; text-transform: uppercase; }
body.host .appbar:not(:has(.back)) h1 { grid-column: 1 / 3; }
body.host .appbar .back { grid-column: 1; margin-left: -12px; color: var(--print-white); }
body.host .appbar button { grid-column: 3; min-height: 44px; color: var(--print-white); background: transparent; border: 0; font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
body.host .appbar :focus-visible { outline: 2px solid var(--print-white); outline-offset: 2px; }
body.host section.event { border-top: 0; }
body.host input:not([type="checkbox"], [type="radio"]), body.host textarea { background: var(--raised); color: var(--fg); border: 1px solid var(--line); border-radius: var(--radius-control); }
body.host input:not([type="checkbox"], [type="radio"]) { height: 48px; padding: 0 var(--space-md); }
body.host input:focus, body.host textarea:focus { border-color: var(--wrapper-cobalt); }
body.host input[role="switch"] { height: 32px; padding: 0; border: 0; border-radius: var(--radius-pill); background: var(--line); }
body.host input[role="switch"]:checked { background: var(--wrapper-cobalt); }
body.host button.secondary, body.host button.copy, body.host button.share { color: var(--link); border-color: var(--wrapper-cobalt); }
body.host .appbar button.secondary { color: var(--print-white); border: 0; }
body.host a.pill { color: var(--print-white); }
body.host a.outline { color: var(--link); border-color: var(--wrapper-cobalt); }
body.host .linkrow button.icon { color: var(--link); border: 0; }
body.host button.danger { color: var(--danger-text); border-color: var(--void-red); background: transparent; }
body.host div.card, body.host form.card { background: var(--raised); border-color: var(--line); border-radius: var(--radius-control); }
body.host .events { display: flex; flex-direction: column; gap: var(--space-sm); }
body.host a.row { gap: var(--space-md); min-height: 72px; padding: var(--space-sm) var(--space-md) var(--space-sm) var(--space-sm); background: var(--raised); border-radius: var(--radius-control); color: var(--fg); }
body.host a.row .cover { border-radius: 0; }
body.host a.row strong { font-weight: 600; line-height: 1.3; }
body.host a.row .stamp { align-self: flex-start; margin-top: 2px; padding: 0 var(--space-sm); border: 1px solid var(--void-red); border-radius: var(--radius-counter); color: var(--danger-text); font: 700 0.8125rem/1.5 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
body.host .empty { margin-block: var(--space-xl); text-align: center; color: var(--muted); }
body.host a.fab { background: var(--wrapper-cobalt); color: var(--print-white); }
body.host.auth { display: block; min-height: 100vh; min-height: 100dvh; padding-bottom: var(--space-lg); text-align: left; }
body.host.auth > main { max-width: 24rem; margin: var(--space-lg) auto; padding-inline: var(--space-md); }
body.host.auth > main > form { border: 0; padding: 0; margin: var(--space-md) 0; }
dialog.sheet button.danger { background: transparent; color: var(--danger-text); border-color: var(--void-red); }
dialog.sheet button.danger:active { background: color-mix(in srgb, var(--void-red) 15%, transparent) }
dialog.sheet .error { margin: var(--space-sm) 0; color: var(--danger-text); }
.field-error { margin: var(--space-xs, 4px) 0 0; font-size: 1rem; color: var(--danger-text); }
html body input[aria-invalid="true"][name], html body input[aria-invalid="true"][name]:focus { border-color: var(--void-red); }
@media (min-width: 480px) { form button, p button { width: auto; } input:not([type="checkbox"]) { max-width: 28rem; } }
dialog.sheet button.sheet-x, #delete-sheet button.sheet-x { display: none; }
dialog.sheet::before, #delete-sheet::before { content: ""; position: absolute; top: var(--space-sm); left: 50%; width: 36px; height: 4px; margin-left: -18px; border-radius: var(--radius-pill); background: var(--muted); opacity: 0.6; pointer-events: none; }
@media (min-width: 600px) {
  dialog.sheet::before, #delete-sheet::before { display: none; }
  dialog.sheet, #delete-sheet { inset: 0; margin: auto; height: fit-content; max-height: calc(100vh - 2 * var(--space-lg)); overflow: auto; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding: var(--space-lg); border-radius: var(--radius-sheet); box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5); animation: none; }
  dialog.sheet:has(> button.sheet-x), #delete-sheet { position: fixed; padding-top: calc(var(--space-lg) + 32px); }
  dialog.sheet button.sheet-x, #delete-sheet button.sheet-x { display: flex; align-items: center; justify-content: center; position: absolute; top: var(--space-sm); right: var(--space-sm); width: 44px; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: var(--radius-pill); background: transparent; border-color: transparent; color: var(--fg); font-size: 1.5rem; line-height: 1; }
  #delete-sheet button.sheet-x { color: var(--print-white); }
}
@media (min-width: 600px) and (max-width: 899px) {
  #comments-panel { inset: 0; margin: auto; height: fit-content; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding-bottom: var(--space-md); border-radius: var(--radius-sheet); animation: none; }
}
@media (forced-colors: active) {
  .phone #add, body.event #add { background: ButtonFace; color: ButtonText; border: 4px solid ButtonText; forced-color-adjust: none; }
  .phone #add svg, body.event #add svg { stroke: ButtonText; }
  .tab[aria-pressed="true"], .phone .tab[aria-pressed="true"], body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current] { background: Highlight; color: HighlightText; border: 2px solid ButtonText; forced-color-adjust: none; }
  :focus-visible, body.event #add:focus-visible, body.event #top :focus-visible, #viewer button:focus-visible, #viewer a:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
}
@media print {
  body.info { background: #fff; color: #000; }
  body.info .band { background: none; color: #000; border-bottom: 0; padding-top: 0; }
  body.info .updated { color: #000; }
  body.info a { color: #000; }
  body.info :is(footer, button, nav) { display: none; }
}
`;

// FNV-1a: a short sync hash is enough to change the URL whenever the CSS changes.
function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export const STYLESHEET_CSS = STYLES_CSS;
export const STYLESHEET_PATH_PATTERN = /^\/assets\/styles\.([0-9a-f]+)\.css$/;
export const STYLESHEET_URL = `/assets/styles.${hashText(STYLES_CSS)}.css`;

export const STYLES = `<link rel="stylesheet" href="${STYLESHEET_URL}">`;
