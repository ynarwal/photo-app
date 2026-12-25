import { ALUMNI_FONT_FACE, ALUMNI_FONT_STACK, ALBERT_FONT_FACE, ALBERT_FONT_STACK, JETBRAINS_MONO_FONT_FACE, JETBRAINS_MONO_FONT_STACK } from "../fonts";

export const SHARED_CSS = `
${ALBERT_FONT_FACE}
${ALUMNI_FONT_FACE}
${JETBRAINS_MONO_FONT_FACE}
:root { color-scheme: dark; --bg: #0f0f0f; --fg: #e8e8e8; --raised: #1f1f1f; --surface-2: #282828; --surface-3: #3a3a3a; --muted: #b4b4b4; --faint: #989898; --dim: #5c5c5c; --line: var(--line-dark); --accent: var(--fg); --accent-fg: var(--bg); --link: var(--fg); --danger-text: #f37e61; --live-ink: #8ed3cc; --switch-on: var(--live); --switch-key: var(--muted); --hairline: rgba(255, 255, 255, 0.12); --hairline-strong: rgba(255, 255, 255, 0.2); --track: rgba(255, 255, 255, 0.12); --material: rgba(15, 15, 15, 0.92); --toast-material: rgba(58, 58, 58, 0.92); --scrim: rgba(0, 0, 0, 0.62); --shadow-recess: inset 0 1px 3px rgba(0, 0, 0, 0.6); --shadow-key: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 0 rgba(0, 0, 0, 0.56), 0 2px 3px rgba(0, 0, 0, 0.32); --shadow-1: 0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.2), 0 2px 3px rgba(0, 0, 0, 0.16), 0 6px 12px rgba(0, 0, 0, 0.2); --shadow-2: 0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.16), 0 3px 5px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24), 0 32px 48px rgba(0, 0, 0, 0.28); --shadow-3: var(--shadow-2); --shadow-add: inset 0 0 0 1px rgba(11, 9, 3, 0.16), 0 1px 1px rgba(0, 0, 0, 0.16), 0 3px 5px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24); --shadow-sheet: 0 -1px 0 rgba(255, 255, 255, 0.12), 0 -20px 60px -20px rgba(0, 0, 0, 0.8); }
@media (prefers-color-scheme: light) { :root { color-scheme: light; --bg: #f8f8f8; --fg: #1b1b1b; --raised: #fdfdfd; --surface-2: #eeeeee; --surface-3: #ffffff; --muted: #585858; --faint: #666666; --dim: #929292; --line: var(--line-light); --accent-fg: #f8f8f8; --danger-text: #b23b1d; --live-ink: #035d57; --switch-on: var(--live-ink); --switch-key: var(--surface-3); --hairline: rgba(0, 0, 0, 0.08); --hairline-strong: rgba(0, 0, 0, 0.16); --track: rgba(0, 0, 0, 0.1); --material: rgba(248, 248, 248, 0.92); --toast-material: rgba(255, 255, 255, 0.92); --scrim: rgba(0, 0, 0, 0.4); --shadow-recess: inset 0 1px 3px rgba(0, 0, 0, 0.16), inset 0 -1px 0 rgba(255, 255, 255, 0.7); --shadow-key: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 1px 0 rgba(0, 0, 0, 0.14), 0 2px 3px rgba(0, 0, 0, 0.08); --shadow-1: 0 1px 1px rgba(0, 0, 0, 0.05), 0 2px 3px rgba(0, 0, 0, 0.04), 0 6px 12px rgba(0, 0, 0, 0.05); --shadow-2: 0 1px 1px rgba(0, 0, 0, 0.04), 0 3px 5px rgba(0, 0, 0, 0.05), 0 12px 20px rgba(0, 0, 0, 0.06), 0 32px 48px rgba(0, 0, 0, 0.07); --shadow-3: var(--shadow-2); --shadow-add: inset 0 0 0 1px rgba(11, 9, 3, 0.16), 0 1px 1px rgba(0, 0, 0, 0.04), 0 3px 5px rgba(0, 0, 0, 0.05), 0 12px 20px rgba(0, 0, 0, 0.06); --shadow-sheet: 0 -1px 0 rgba(0, 0, 0, 0.08), 0 -20px 60px -20px rgba(0, 0, 0, 0.2); } }
:root { --gold: #ffba00; --gold-lit: #ffc700; --on-gold: #0b0903; --live: #0fb6ac; --photo-ground: #000000; --body-black: #0f0f0f; --body-raised: #1f1f1f; --counter-black: #000000; --print-white: #f8f8f8; --ink: #1b1b1b; --muted-dark: #b4b4b4; --muted-light: #585858; --line-dark: #303030; --line-light: #e4e4e4; --void-red: #f37e61; --flash-yellow: var(--gold); --font: ${ALBERT_FONT_STACK}; --font-display: ${ALUMNI_FONT_STACK}; --mono: ${JETBRAINS_MONO_FONT_STACK}; --ease: cubic-bezier(0.2, 0.8, 0.2, 1); --ease-sheet: cubic-bezier(0.32, 0.72, 0, 1); --dur-fast: 160ms; --dur-base: 260ms; --dur-sheet: 420ms; --dur-slow: 560ms; --dur-develop: 900ms; --space-xs: 4px; --space-sm: 8px; --space-md: 16px; --space-lg: 24px; --space-xl: 32px; --radius-button: 3px; --radius-control: 8px; --radius-sheet: 20px; --radius-pill: 999px; --column: 40rem; --photos: 75rem; }
@media (prefers-reduced-motion: reduce) { :root { --dur-base: 120ms; --dur-sheet: 160ms; --dur-slow: 160ms; --dur-develop: 200ms; } }
@media (prefers-contrast: more) { :root { --muted: var(--fg); --faint: var(--fg); --muted-dark: var(--print-white); --muted-light: var(--ink); --line-dark: #989898; --line-light: #666666; } }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html { padding-inline: env(safe-area-inset-left) env(safe-area-inset-right); }
body { font: 400 15px/1.5 var(--font); letter-spacing: -0.006em; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; margin: 0 auto; padding: calc(16px + env(safe-area-inset-top)) 16px calc(88px + env(safe-area-inset-bottom)); max-width: 40rem; overflow-wrap: anywhere; background: var(--bg); color: var(--fg); }
a { color: var(--link); }
form.card, div.card { border: 1px solid var(--line); border-radius: 16px; padding: 4px 16px 12px; margin: 16px 0; }
button.danger { background: color-mix(in srgb, var(--danger-text) 12%, transparent); color: var(--danger-text); border-color: transparent; }
label { display: block; margin: 12px 0; }
label:has(> :is(input:not([type="checkbox"], [type="radio"]), textarea, select)) { color: var(--muted); font-size: 13px; font-weight: 550; }
input, button, textarea, select { font: inherit; font-size: 16px; min-height: 44px; padding: 8px 12px; }
input:not([type="checkbox"]) { display: block; width: 100%; margin-top: 8px; }
input:not([type="checkbox"], [type="radio"], [type="file"]), textarea, select { min-height: 52px; padding: 0 16px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); background: var(--raised); color: var(--fg); font-weight: 400; caret-color: var(--fg); transition: border-color var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease); }
textarea { padding: 14px 16px; }
:is(input:not([type="checkbox"], [type="radio"], [type="file"]), textarea, select):hover { border-color: color-mix(in srgb, var(--fg) 26%, transparent); }
::placeholder { color: var(--faint); opacity: 1; }
::selection { background: color-mix(in srgb, var(--gold) 35%, transparent); color: var(--fg); }
input:focus { outline: none; border-color: var(--accent); }
:is(input:not([type="checkbox"], [type="radio"], [type="file"]), textarea, select):focus { border-color: var(--accent); background: var(--raised); box-shadow: 0 0 0 4px color-mix(in srgb, var(--fg) 10%, transparent); }
body :is(input, textarea):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.switch-row small { display: block; font-size: 0.8rem; opacity: 0.7; font-weight: 400; }
input[role="switch"] { appearance: none; position: relative; flex: none; width: 46px; height: 28px; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 999px; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline-strong), var(--shadow-recess); cursor: pointer; transition: background-color var(--dur-fast) var(--ease); }
input[role="switch"]::before { content: ""; position: absolute; top: 2px; left: 2px; width: 24px; height: 24px; border-radius: 50%; background: var(--switch-key); box-shadow: var(--shadow-key); transition: transform var(--dur-fast) var(--ease); }
input[role="switch"]:checked { background: var(--switch-on); }
input[role="switch"]:checked::before { transform: translateX(18px); background: #ffffff; }
input[role="switch"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.password-field { display: flex; align-items: flex-end; gap: var(--space-sm); margin: 12px 0; }
.password-field label { flex: 1; min-width: 0; margin: 0; }
.password-field button.show-password, body.join main form .password-field button.show-password { flex: none; width: 76px; min-height: 52px; margin: 0; padding: 0; border: 1px solid var(--hairline-strong); background: var(--raised); color: var(--fg); font: 600 15px/20px var(--font); }
.show-password span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
input[type="file"] { padding: 8px 0; }
fieldset.mode { min-width: 0; border: 0; margin: 12px 0; padding: 0; }
fieldset.mode legend { padding: 0; }
fieldset.mode label { display: grid; grid-template-columns: auto 1fr; column-gap: 12px; align-items: center; margin: 8px 0; }
fieldset.mode input { display: block; width: 20px; min-height: 0; height: 20px; margin: 0; padding: 0; }
fieldset.mode .note { grid-column: 2; margin: 0; color: var(--muted); font-size: 0.875rem; }
input[type="date"] { appearance: none; -webkit-appearance: none; min-width: 0; text-align: left; }
input[type="date"]::-webkit-date-and-time-value { text-align: left; margin: 0; }
input:is([type="date"], [type="datetime-local"]) { display: flex; align-items: center; appearance: none; -webkit-appearance: none; min-width: 0; }
input[type="datetime-local"]::-webkit-date-and-time-value { text-align: left; margin: 0; }
/* Phones show an empty date field as a blank box. Chrome ignores ::before on the field itself, so its label draws the hint. */
@media (pointer: coarse), (hover: none) { label:has(> input[type="date"]:required:invalid) { position: relative; } label:has(> input[type="date"]:required:invalid)::after { content: "Choose a date"; content: "Choose a date" / ""; position: absolute; left: 17px; bottom: 0; height: 52px; color: var(--faint); font: 400 16px/52px var(--font); pointer-events: none; } }
button { cursor: pointer; min-height: 44px; border: 1px solid var(--accent); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font-size: 15px; font-weight: 600; padding: 0 18px; }
button.secondary, button.copy, button.share { background: var(--raised); color: var(--fg); border-color: var(--hairline); box-shadow: var(--shadow-key); }
button.icon { min-width: 44px; padding: 0; }
button:disabled:not([aria-busy="true"]) { opacity: 0.38; cursor: default; }
button { -webkit-tap-highlight-color: transparent; }
/* On an iPhone a slow press on a button would otherwise select the page's text, and on a link button open a blank preview. */
button, a.button, #bar, #selectbar, #top .actions, #viewer .pill { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
:where(button):active { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)) }
button:is(.secondary, .copy, .share):active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none }
:is(.tab, .tabs a, .chip, .welcome button, button.sheet-close, button.sheet-x, #select-toggle, #filter-btn):not([aria-pressed="true"], [aria-current]):active { background: color-mix(in srgb, var(--fg) 10%, transparent); }
button.danger:active { background: color-mix(in srgb, var(--danger-text) 20%, transparent) }
@media (prefers-reduced-motion: no-preference) { button { transition: transform 0.1s, background-color 0.1s; } :where(button):active { transform: scale(0.97); } }
button:focus-visible, a.cta:focus-visible, a.pill:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
summary, a { display: inline-flex; align-items: center; min-height: 44px; }
form button, p button { width: 100%; margin: 4px 0; }
figure { margin: 0; }
#tabs { display: flex; gap: 8px; overflow-x: auto; padding: 4px 0 8px; }
.tab { flex: none; width: auto; margin: 0; }
#toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#toolbar #tabs { padding: 0; max-width: 100%; }
img { max-width: 100%; }
.wordmark { font: 600 17px/1 var(--font); letter-spacing: -0.02em; text-transform: lowercase; color: var(--fg); white-space: nowrap; }
.wordmark { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.wordmark .wm-dot { color: var(--gold); }
body.auth { display: flex; flex-direction: column; justify-content: center; min-height: 100vh; min-height: 100dvh; padding-block: calc(80px + env(safe-area-inset-top)) calc(80px + env(safe-area-inset-bottom)); max-width: 412px; }
body.auth h1 { margin: 0 0 var(--space-sm); font: 300 40px/1.04 var(--font-display); text-wrap: balance; }
@media (max-width: 599px) { body.auth h1 { font-size: 34px; } }
body.auth > p:not(.wordmark) { margin: 0; color: var(--muted); font-size: 17px; text-wrap: pretty; }
body.auth .wordmark { position: absolute; top: env(safe-area-inset-top); left: calc(var(--space-md) + env(safe-area-inset-left)); display: flex; align-items: center; height: 56px; margin: 0; }
@keyframes spin { to { transform: rotate(360deg); } }
button[aria-busy="true"] { cursor: progress; }
button[aria-busy="true"] svg { display: none; }
button[aria-busy="true"]::before { content: ""; display: inline-block; flex: none; width: 14px; height: 14px; margin-right: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
button.icon[aria-busy="true"]::before, button.pill[aria-busy="true"]::before { margin-right: 0; }
@media (prefers-reduced-motion: reduce) { button[aria-busy="true"]::before { animation-duration: 2s; } }
#grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 2px; }
#viewer button:focus-visible, #viewer a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
#delete-sheet { position: fixed; inset: auto 0 0 0; margin: 0; max-width: none; width: 100%; padding: var(--space-lg) 20px calc(var(--space-lg) + env(safe-area-inset-bottom)); border: 0; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised); color: var(--print-white); box-shadow: var(--shadow-sheet); animation: sheet-up var(--dur-sheet) var(--ease-sheet); }
#delete-sheet::backdrop { background: var(--scrim); }
#delete-sheet button { width: 100%; min-height: 52px; margin: var(--space-sm) 0 0; border-radius: var(--radius-button); font-size: 17px; }
#delete-sheet .danger { background: color-mix(in srgb, var(--void-red) 12%, transparent); color: var(--void-red); border-color: transparent; }
#delete-sheet .danger:active { background: color-mix(in srgb, var(--void-red) 20%, transparent); }
#delete-title { margin: 0 0 var(--space-sm); font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; }
@keyframes sheet-up { from { transform: translateY(100%); } }
@keyframes sheet-fade { from { opacity: 0; } }
@keyframes dialog-in { from { opacity: 0; transform: scale(0.98); } }
#viewer .pill svg, #viewer .round svg, #viewer .step svg, #comments-panel .panel-head button svg, dialog.sheet button.sheet-close svg, button.sheet-x svg { width: 22px; height: 22px; }
button.open, #viewer .pill, .settings-group .setting-row { -webkit-tap-highlight-color: transparent; }
#stage { flex: 1; min-height: 0; display: flex; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; scrollbar-width: none; touch-action: pan-x; overscroll-behavior: contain; }
#stage::-webkit-scrollbar { display: none; }
#stage .slide { flex: 0 0 100%; min-width: 0; display: flex; scroll-snap-align: center; scroll-snap-stop: always; }
#stage .slide[hidden] { display: none; }
#stage img { flex: 1; min-width: 0; object-fit: contain; width: 100%; }
#stage img:not([src]) { visibility: hidden; }
#top { position: sticky; top: 0; z-index: 1; margin: 0 -16px 8px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; background: color-mix(in srgb, var(--bg) 80%, transparent); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
.appbar { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; margin: -16px -16px 8px; min-height: calc(56px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 16px 0; background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-bottom: 1px solid var(--hairline); }
.appbar h1 { flex: 1; min-width: 0; margin: 0; font-size: 20px; line-height: 1.3; overflow-wrap: break-word; word-break: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.appbar .back { justify-content: center; flex: none; width: 44px; margin-left: -12px; border-radius: 50%; color: var(--fg); }
.appbar .back svg { width: 24px; height: 24px; }
.appbar form { margin: 0; }
.appbar button { width: auto; min-height: 44px; margin: 0; padding: 0 8px; border: 0; font-size: 14px; }
#top { display: flex; align-items: center; gap: 8px; }
#top .title { flex: 1; min-width: 0; }
#top h1 { margin: 0; font-size: 20px; line-height: 1.3; overflow-wrap: break-word; }
#count { margin: 0; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
#bar { position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: calc(100vw - 32px); z-index: 2; }
dialog.sheet { position: fixed; inset: auto 0 var(--keyboard, 0px) 0; margin: 0 auto; max-width: var(--column); width: 100%; padding: var(--space-lg) 20px calc(var(--space-lg) + env(safe-area-inset-bottom)); border: 0; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--raised); color: var(--fg); box-shadow: var(--shadow-sheet); animation: sheet-up var(--dur-sheet) var(--ease-sheet); max-height: calc(100vh - 40px); max-height: calc(var(--visible-height, 100dvh) - 40px); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
@media (prefers-reduced-motion: reduce) { dialog.sheet, #delete-sheet { animation: sheet-fade var(--dur-sheet) ease-out; } }
@media (max-width: 599px) { dialog.sheet { max-height: calc(100vh - 40px - env(safe-area-inset-top)); max-height: calc(var(--visible-height, 100dvh) - 40px - env(safe-area-inset-top)); } }
@supports not (height: 1dvh) { dialog.sheet { max-height: calc(100vh - 40px); } @media (max-width: 599px) { dialog.sheet { max-height: calc(100vh - 40px - env(safe-area-inset-top)); } } }
dialog.sheet::backdrop { background: var(--scrim); }
.section-label, dialog.sheet h2.section-label { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; text-transform: none; }
dialog.sheet h2 { margin: 0 0 var(--space-sm); font-size: 20px; font-weight: 600; line-height: 1.25; letter-spacing: -0.02em; }
dialog.sheet .hint { margin: 0; color: var(--muted); }
dialog.sheet .hint + .hint { margin-top: var(--space-sm); } dialog.sheet .delete-count { margin: 0 0 var(--space-sm); } dialog.sheet form.delete-event label { margin: var(--space-md) 0 0; } dialog.sheet form.delete-event bdi { color: var(--fg); }
dialog.sheet .sheet-header { margin-bottom: var(--space-sm); display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); }
dialog.sheet .sheet-header h2 { margin: 0; }
#filter-sheet .sheet-header { position: sticky; top: calc(-1 * var(--space-lg)); z-index: 1; margin: calc(-1 * var(--space-sm)) -20px var(--space-sm); padding: var(--space-sm) 20px; background: var(--raised); }
dialog.sheet .sheet-header button { flex: none; overflow-wrap: normal; }
dialog.sheet .hint, dialog.sheet .note, dialog.sheet .new-sheet-hint { font-size: 0.875rem; }
dialog.sheet button.sheet-close { display: flex; align-items: center; justify-content: center; width: 44px; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: var(--radius-button); background: transparent; border-color: transparent; color: var(--muted); }
@media (hover: hover) { dialog.sheet button.sheet-close:hover { background: var(--surface-2); color: var(--fg); } }
dialog.sheet button.text { width: auto; min-width: 44px; margin: 0; padding: 0 var(--space-sm); background: transparent; border-color: transparent; color: var(--fg); }
dialog.sheet .error, dialog.sheet .failed-msg { margin: var(--space-sm) 0 0; color: var(--danger-text); }
dialog.sheet input:not([type="checkbox"]) { height: 52px; padding: 0 var(--space-md); border-radius: var(--radius-control); background: var(--raised); color: var(--fg); border: 1px solid var(--hairline-strong); }
#signin-sheet input { font-size: 18px; }
dialog.sheet input:where(:not([type="checkbox"], [type="radio"])):focus { border-color: var(--accent); background: var(--raised); }
dialog.sheet button { width: 100%; min-height: 52px; margin: var(--space-sm) 0 0; border-radius: var(--radius-button); font-size: 17px; background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
dialog.sheet button:not(.sheet-close, .text, .secondary, .danger):active { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)) }
dialog.sheet button.secondary { background: var(--raised); color: var(--fg); border-color: var(--hairline); }
dialog.sheet button.secondary:active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)) }
dialog.sheet button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
figure.arrived img.loaded { animation: develop var(--dur-develop) var(--ease); }
@keyframes develop { from { opacity: 0; transform: scale(0.88); filter: grayscale(1) brightness(1.5); border-radius: 8px; } 45% { opacity: 1; } }
@keyframes arrive { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { dialog.sheet { animation: none; } figure.arrived img.loaded { animation: arrive 200ms ease-out; } }
#add { width: 56px; height: 56px; min-height: 56px; padding: 0; margin: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#add svg { width: 28px; height: 28px; }
body.event { max-width: none; padding: 0 0 calc(136px + env(safe-area-inset-bottom)); }
body.event a { color: var(--fg); }
.phone #top, body.event #top { --pad: max(var(--space-md), calc((100% - var(--photos)) / 2)); display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 0; padding: calc(6px + env(safe-area-inset-top)) var(--pad) 10px; background: none; color: var(--fg); border-top: var(--brand-line, 0); border-bottom: 1px solid transparent; -webkit-backdrop-filter: none; backdrop-filter: none; }
/* The blur sits on a layer behind, because a blurred header would trap the fixed bottom-bar buttons inside it. */
.phone #top::after, body.event #top::after { content: ""; position: absolute; inset: 0; z-index: -1; background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
.phone #top::before, body.event #top::before { content: ""; order: 1; flex-basis: 100%; }
.phone #top h1, body.event #top h1 { margin: 0; font: 600 17px/1.25 var(--font); letter-spacing: -0.01em; color: var(--fg); flex: 1 1 0; min-width: 0; overflow-wrap: break-word; word-break: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
#counter { order: 4; min-width: 4ch; text-align: right; color: var(--fg); font: 500 13px/16px var(--mono); font-variant-numeric: tabular-nums; }
#dateline { order: 2; margin: 0; color: var(--muted); font: 400 13px/16px var(--font); }
#dateline::after { content: ""; display: inline-block; vertical-align: middle; width: 2px; height: 2px; margin-left: 6px; border-radius: 50%; background: var(--faint); }
.live-dot { order: 3; flex: none; margin-left: 3px; width: 6px; height: 6px; border-radius: 50%; background: var(--live); box-shadow: 0 0 0 3px color-mix(in srgb, var(--live) 22%, transparent); animation: live-pulse 2.4s var(--ease) infinite; }
@keyframes live-pulse { 50% { box-shadow: 0 0 0 3px transparent; } }
@media (prefers-reduced-motion: reduce) { .live-dot { animation: none; } }
.count-word { order: 5; color: var(--muted); font: 400 13px/16px var(--font); }
.phone #top, body.event #top { z-index: 3; }
.phone #top, body.event #top { transition: border-color 150ms ease-out; }
@media (prefers-reduced-motion: reduce) { body.event #top { transition: none; } }
body.event #top :focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
body.event > .event-cover { display: block; width: 100%; max-width: 75rem; margin: 0 auto; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 0; background: var(--line); }
@media (min-width: 601px) { body.event > .event-cover { max-height: 40vh; } }
@media (min-width: 900px) { body.event > .event-cover { aspect-ratio: 21 / 9; } }
.phone #toolbar, body.event #toolbar { flex-wrap: nowrap; gap: var(--space-xs); overflow: visible; padding: 2px 0 var(--space-sm); margin-block: 0; }
.phone #toolbar > *, body.event #toolbar > * { flex: none; }
.phone #toolbar #tabs, body.event #toolbar #tabs { flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
#tabs::-webkit-scrollbar { display: none; }
.phone #toolbar #tabs, body.event #toolbar #tabs, body.host .tabs { flex: 0 1 auto; gap: 0; width: fit-content; max-width: 100%; padding: 3px; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); }
.phone #toolbar #tabs, body.event #toolbar #tabs { margin-inline-end: auto; }
#tabs::after { content: ""; position: sticky; right: 0; z-index: 1; flex: none; width: var(--space-lg); border-radius: 0 var(--radius-pill) var(--radius-pill) 0; background: linear-gradient(to right, transparent, var(--surface-2)); pointer-events: none; }
@supports (animation-timeline: scroll(x)) { #tabs::after { margin-inline-start: calc(-1 * var(--space-lg)); opacity: 0; animation: tabs-end linear; animation-timeline: scroll(x); } }
@keyframes tabs-end { from, 90% { opacity: 1; } to { opacity: 0; } }
dialog.sheet fieldset { margin: 0 0 var(--space-md); padding: 0; border: 0; }
dialog.sheet legend { padding: 0; margin-bottom: var(--space-xs); color: var(--fg); font: inherit; }
fieldset.mode input[type="radio"], dialog.sheet input[type="radio"] { appearance: none; display: grid; place-items: center; flex: none; width: 20px; height: 20px; min-height: 0; margin: 0; padding: 0; border: 1.5px solid var(--dim); border-radius: 50%; background: var(--raised); cursor: pointer; }
fieldset.mode input[type="radio"]::before, dialog.sheet input[type="radio"]::before { content: ""; width: 10px; height: 10px; border-radius: 50%; background: var(--fg); transform: scale(0); }
fieldset.mode input[type="radio"]:checked, dialog.sheet input[type="radio"]:checked { border-color: var(--fg); }
fieldset.mode input[type="radio"]:checked::before, dialog.sheet input[type="radio"]:checked::before { transform: none; }
fieldset.mode input[type="radio"]:disabled, dialog.sheet input[type="radio"]:disabled { opacity: 0.38; cursor: default; }
@media (prefers-reduced-motion: no-preference) { fieldset.mode input[type="radio"]::before, dialog.sheet input[type="radio"]::before { transition: transform var(--dur-base) cubic-bezier(0.34, 1.56, 0.64, 1); } }
@media (forced-colors: active) { fieldset.mode input[type="radio"], dialog.sheet input[type="radio"] { appearance: auto; } }
.phone .tab, body.event .tab, body.host .tabs a { min-height: 44px; padding: 0 14px; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; text-transform: none; }
.phone #toolbar { padding-inline: var(--space-md); }
.phone .tab { display: flex; align-items: center; }
.phone .tab:hover, body.event .tab:hover, body.host .tabs a:hover { color: var(--fg); }
.phone .tab[aria-pressed="true"], body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current] { background: var(--surface-3); box-shadow: var(--shadow-key); color: var(--fg); }
:is(.phone .tab, body.event .tab)[aria-pressed="true"]::before, body.host .tabs a[aria-current]::before { content: ""; display: inline-block; flex: none; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--live); vertical-align: 1px; }
:is(body.event .tab, body.host .tabs a):focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
.phone #roll, body.event #roll { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin-inline: max(0px, calc((100% - var(--photos)) / 2)); }
.phone #grid, body.event #grid { display: contents; }
.phone #grid figure, body.event #grid figure { min-width: 0; background: var(--line); aspect-ratio: 1; content-visibility: auto; contain-intrinsic-size: auto 120px; }

@media (prefers-reduced-motion: reduce) { ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; } }
.phone #bar, body.event #bar { left: 0; right: 0; bottom: 0; max-width: none; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: var(--space-sm); padding: 8px var(--space-md) calc(8px + env(safe-area-inset-bottom)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline); }
.phone #add, body.event #add { grid-column: 2; grid-row: 1; width: 72px; height: 72px; min-height: 72px; border: 0; background: var(--gold); color: var(--on-gold); box-shadow: var(--shadow-add); transition: transform 0.1s, filter 0.1s; }
body.event #add:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.phone #add svg, body.event #add svg { width: 28px; height: 28px; stroke-width: 2; }
#toast { position: fixed; z-index: 5; inset: auto auto calc(112px + env(safe-area-inset-bottom)) 50%; transform: translateX(-50%); max-width: calc(100vw - 32px); width: max-content; margin: 0; border: 0; overflow: visible; min-height: 44px; padding: 0 0 0 18px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font-size: 14px; font-weight: 600; line-height: 20px; text-align: left; box-shadow: var(--shadow-2); animation: toast-in var(--dur-slow) var(--ease); }
#toast:popover-open { display: flex; align-items: center; }
@supports not selector(:popover-open) { #toast { display: none; } #toast.shown { display: flex; align-items: center; } }
#toast:has(#toast-message:empty) { opacity: 0; animation: none; }
#toast-message { margin: 0; padding: 12px 0; color: inherit; font: inherit; }
#toast #toast-dismiss { flex: none; display: grid; place-items: center; width: 44px; min-width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-pill); background: transparent; box-shadow: none; color: inherit; }
#toast #toast-dismiss:active { background: color-mix(in srgb, var(--fg) 10%, transparent); }
#toast #toast-dismiss:focus-visible { outline: 2px solid var(--fg); outline-offset: -4px; }
#toast-dismiss svg { width: 20px; height: 20px; }
:is(dialog.sheet, #delete-sheet) > #toast { top: calc(var(--space-sm) + env(safe-area-inset-top)); bottom: auto; }
@keyframes toast-in { from { opacity: 0; translate: 0 12px; } }
@keyframes toast-fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { #toast { animation: toast-fade var(--dur-slow) ease-out; } }
body.host { --pad: max(var(--space-md), calc((100% - var(--column)) / 2 + var(--space-md))); max-width: none; padding: 0 0 calc(96px + env(safe-area-inset-bottom)); }
body.host > :not(.appbar, .skip-link, dialog, script) { margin-inline: var(--pad); }
main:focus { outline: none; }
.skip-link { position: absolute; left: -9999px; top: 0; }
.skip-link:focus-visible { left: var(--space-sm); top: calc(var(--space-sm) + env(safe-area-inset-top)); z-index: 100; display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--space-md); background: var(--bg); color: var(--fg); border-radius: var(--radius-button); outline: 2px solid var(--fg); font: 600 14px/1.2 var(--font); text-decoration: none; }
a.wordmark { display: inline-flex; align-items: center; min-height: 44px; text-decoration: none; }
a.wordmark:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
body.host a { color: var(--link); }
body.host .appbar { position: relative; display: grid; grid-template-columns: max-content 1fr auto; grid-template-rows: 56px; align-items: center; column-gap: var(--space-sm); min-height: 0; margin: 0 0 var(--space-md); padding: env(safe-area-inset-top) var(--pad) 0; background: var(--material); color: var(--fg); border-bottom: 0; -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
body.host .appbar::after { content: ""; position: absolute; inset: calc(56px + env(safe-area-inset-top)) 0 auto; border-top: 1px solid var(--hairline); }
body.host .appbar h1 { grid-row: 2; grid-column: 1 / -1; margin: var(--space-lg) 0 var(--space-sm); color: var(--fg); font: 300 40px/1.04 var(--font-display); letter-spacing: normal; text-transform: none; text-wrap: balance; }
@media (max-width: 599px) { body.host .appbar h1 { font-size: 34px; } }
body.host .appbar .back, body.host .appbar .wordmark { grid-row: 1; grid-column: 1 / 3; justify-self: start; }
body.host .appbar .back { gap: 4px; width: auto; max-width: 100%; margin-left: -8px; padding-right: 12px; border-radius: var(--radius-button); color: var(--fg); font: 600 14px/1.2 var(--font); text-decoration: none; }
body.host .appbar .back span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
body.host .appbar .back svg { flex: none; }
@media (hover: hover) { body.host .appbar .back:hover { background: var(--surface-2); } }
body.host .appbar .wordmark { margin: 0; font: 600 17px/1 var(--font); letter-spacing: -0.02em; text-transform: lowercase; color: var(--fg); }
body.host .appbar > form, body.host .appbar > button { grid-row: 1; grid-column: 3; }
body.host .appbar button { min-height: 44px; margin-right: -12px; padding: 0 12px; border: 0; border-radius: var(--radius-button); color: var(--muted); background: transparent; font: 600 14px/1.2 var(--font); letter-spacing: normal; text-transform: none; }
@media (hover: hover) { body.host .appbar button:hover { background: var(--surface-2); color: var(--fg); } }
body.host .appbar :focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
body.host button.secondary, body.host button.copy, body.host button.share { color: var(--fg); border-color: var(--hairline); }
body.host .appbar button.secondary { color: var(--muted); background: transparent; border: 0; box-shadow: none; }
body.host a.outline { color: var(--link); }
body.host button.danger { color: var(--danger-text); border-color: transparent; background: color-mix(in srgb, var(--danger-text) 12%, transparent); }
body.host div.card, body.host form.card { padding: 20px; border: 0; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); }
body.host fieldset.mode { margin: var(--space-lg) 0 0; }
body.host fieldset.mode legend { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); }
body.host fieldset.mode label { row-gap: 2px; min-height: 44px; margin: 0; padding: var(--space-sm) 0; font: 600 15px/1.4 var(--font); cursor: pointer; }
body.host fieldset.mode .note { color: var(--faint); font: 400 13px/1.5 var(--font); }
body.host .empty { margin-block: var(--space-xl); text-align: center; color: var(--muted); }
body.host.auth { padding-block: calc(80px + env(safe-area-inset-top)) calc(80px + env(safe-area-inset-bottom)); }
body.host.auth > main { box-sizing: content-box; max-width: 380px; width: calc(100% - 2 * var(--space-md)); margin: 0 auto; padding-inline: var(--space-md); }
body.host.auth .appbar { position: static; display: block; width: 100%; max-width: 412px; margin: 0 auto; padding: 0 var(--space-md); -webkit-backdrop-filter: none; backdrop-filter: none; }
body.host.auth .appbar h1 { margin: 0 0 var(--space-sm); font: 300 40px/1.04 var(--font-display); letter-spacing: normal; }
@media (max-width: 599px) { body.host.auth .appbar h1 { font-size: 34px; } }
body.host.auth > main > p { margin: 0; color: var(--muted); font: 400 17px/1.5 var(--font); letter-spacing: normal; text-wrap: pretty; }
body.host.auth > main > :is(p, form) + p { margin-top: var(--space-lg); font: 400 15px/1.5 var(--font); }
body.host.auth > main > p.sent-to { margin-top: var(--space-md); padding: 12px var(--space-md); border-radius: var(--radius-control); background: var(--surface-2); color: var(--fg); font: 500 15px/1.5 var(--mono); overflow-wrap: anywhere; }
body.host.auth > main > form { margin: var(--space-xl) 0 0; }
body.host.auth > main > form + form { margin-top: var(--space-sm); }
body.host.auth > main > form label { margin: 0; }
body.host.auth > main > form button[type="submit"] { width: 100%; min-height: 52px; margin: var(--space-md) 0 0; border-radius: var(--radius-button); font: 600 17px/1 var(--font); }
body.host.auth > main a { color: var(--fg); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
@media (hover: hover) { body.host.auth > main a:hover { text-decoration-color: currentColor; } }
dialog.sheet button.danger { background: color-mix(in srgb, var(--danger-text) 12%, transparent); color: var(--danger-text); border-color: transparent; }
dialog.sheet button.danger:active { background: color-mix(in srgb, var(--danger-text) 20%, transparent) }
dialog.sheet .error { margin: var(--space-sm) 0; color: var(--danger-text); }
.field-error { margin: var(--space-xs, 4px) 0 0; font-size: 1rem; color: var(--danger-text); }
html body input[aria-invalid="true"][name], html body input[aria-invalid="true"][name]:focus { border-color: var(--danger-text); }
@media (min-width: 480px) { form button, p button { width: auto; } input:not([type="checkbox"]) { max-width: 28rem; } }
dialog.sheet button.sheet-x, #delete-sheet button.sheet-x { display: none; }
dialog.sheet::before, #delete-sheet::before { content: ""; position: absolute; top: var(--space-sm); left: 50%; width: 36px; height: 5px; margin-left: -18px; border-radius: 3px; background: var(--hairline-strong); pointer-events: none; }
@media (min-width: 600px) {
  dialog.sheet::before, #delete-sheet::before { display: none; }
  dialog.sheet, #delete-sheet { inset: 0; margin: auto; height: fit-content; max-height: calc(100vh - 2 * var(--space-lg)); overflow: auto; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding: var(--space-lg); border-radius: var(--radius-sheet); box-shadow: var(--shadow-3); animation: dialog-in var(--dur-base) var(--ease); }
  dialog.sheet:has(> button.sheet-x), #delete-sheet { position: fixed; padding-top: calc(var(--space-lg) + 32px); }
  dialog.sheet button.sheet-x, #delete-sheet button.sheet-x { display: flex; align-items: center; justify-content: center; position: absolute; top: var(--space-sm); right: var(--space-sm); width: 44px; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: var(--radius-pill); background: transparent; border-color: transparent; color: var(--fg); }
  #delete-sheet button.sheet-x { color: var(--print-white); }
}
:is(dialog.sheet, #delete-sheet):has(> #toast:popover-open) { max-height: calc(var(--visible-height, 100dvh) - 80px - env(safe-area-inset-top)); }
@media (min-width: 600px) { :is(dialog.sheet, #delete-sheet):has(> #toast:popover-open) { max-height: calc(100vh - 160px); } }
@media (min-width: 600px) and (max-height: 480px) { :is(dialog.sheet, #delete-sheet):has(> #toast:popover-open) { top: 80px; bottom: var(--space-sm); max-height: calc(100vh - 88px); } }
@media (min-width: 600px) and (prefers-reduced-motion: reduce) { dialog.sheet, #delete-sheet { animation: sheet-fade var(--dur-base) ease-out; } }
@media (forced-colors: active) {
  .phone #add, body.event #add { background: ButtonFace; color: ButtonText; border: 4px solid ButtonText; forced-color-adjust: none; }
  .phone #add svg, body.event #add svg { stroke: ButtonText; }
  .tab[aria-pressed="true"], .phone .tab[aria-pressed="true"], body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current] { background: Highlight; color: HighlightText; border: 2px solid ButtonText; forced-color-adjust: none; }
  :focus-visible, body.event #add:focus-visible, body.event #top :focus-visible, #viewer button:focus-visible, #viewer a:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
}
@media print {
  body.info { background: #fff; color: #000; }
  body.info .band { background: none; color: #000; border-bottom: 0; padding-top: 0; }
  body.info .band .wordmark { display: none; }
  body.info .band h1 { margin-top: 0; }
  body.info .updated { color: #000; }
  body.info a { color: #000; }
  body.info :is(footer, button, nav) { display: none; }
}
`;
