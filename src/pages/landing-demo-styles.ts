const TRAY_CSS = `
.landing .demo { padding-inline: var(--pad); }
.landing main :is(.demo, .pricing) h2 { max-width: 13em; margin: 0; font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display); letter-spacing: normal; }
.landing .demo .lede { max-width: 60ch; margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font); text-wrap: pretty; }
.landing .tray { margin-top: 48px; border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess); color: var(--fg); }
.landing .fade .tray { opacity: 0; transform: translateY(16px); }
.landing .fade.shown .tray { opacity: 1; transform: none; transition: opacity var(--dur-slow) var(--ease) 70ms, transform var(--dur-slow) var(--ease) 70ms; }
@media (prefers-reduced-motion: reduce) { .landing .fade .tray { transform: none; } }
.landing :is(.paid-tag, .free-tag) { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); }
.landing .free-tag { background: var(--surface-2); color: var(--muted); }
.landing .lede .paid-tag { margin-right: 10px; vertical-align: 2px; }
.landing .demo-news { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const ACCESS_CSS = `
.landing .access .tray { position: relative; display: grid; grid-template-columns: 1fr 1fr; justify-items: center; gap: 0 var(--space-sm); padding: var(--space-md) 12px var(--space-lg); }
.landing .ways { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); grid-column: 1 / -1; width: 100%; max-width: 30rem; padding: 3px; border-radius: var(--radius-pill); background: color-mix(in srgb, #000000 6%, var(--surface-2)); box-shadow: var(--shadow-recess); isolation: isolate; }
.landing .ways::before { content: ""; position: absolute; inset: 3px auto 3px 3px; z-index: -1; width: calc((100% - 6px) / 3); border-radius: var(--radius-pill); background: var(--surface-3); box-shadow: var(--shadow-key); transition: transform var(--dur-base) var(--ease); }
.landing .ways:has([value="password"]:checked)::before { transform: translateX(100%); }
.landing .ways:has([value="invite"]:checked)::before { transform: translateX(200%); }
.landing .ways label { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 64px; margin: 0; padding: 8px 2px; color: var(--muted); font: 600 14px/1.2 var(--font); cursor: pointer; }
.landing .ways label:has(:checked), .landing .ways label:hover { color: var(--fg); }
.landing .ways input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.landing .ways label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: var(--radius-pill); }
.landing .rule { grid-column: 1 / -1; min-height: 3em; max-width: 24em; margin: var(--space-md) 0; font: 400 17px/1.5 var(--font); text-align: center; text-wrap: balance; }
.landing .access [data-way] { display: none; }
.landing .access:has([value="link"]:checked) [data-way="link"], .landing .access:has([value="password"]:checked) [data-way="password"], .landing .access:has([value="invite"]:checked) [data-way="invite"] { display: revert; }
.landing .door { --zoom: 0.45; margin: 0; }
@media (min-width: 360px) { .landing .door { --zoom: 0.53; } }
@media (min-width: 390px) { .landing .door { --zoom: 0.58; } }
@media (min-width: 480px) { .landing .door { --zoom: 0.72; } }
.landing .door .device { padding: 6px; border-radius: var(--radius-sheet); }
.landing .door .screen { border-radius: calc(var(--radius-sheet) - 6px); }
.landing .door .frame { width: 250px; height: 430px; }
.landing .door .top { padding-inline: 16px; }
.landing .door .track { margin-inline: 12px; }
.landing .door .photos { margin-top: 12px; }
.landing .gate { position: absolute; inset: 0; background: var(--bg); color: var(--fg); }
.landing .gate-top { display: flex; align-items: center; height: 60px; padding: 0 16px; border-bottom: 1px solid var(--hairline); font: 600 18px/1.25 var(--font); white-space: nowrap; overflow: hidden; }
.landing .gate[data-way="password"] .gate-top { border-top: 6px solid var(--wrapper-cobalt); }
.landing .gate p { margin: 0 16px; }
.landing .gate .gate-lead { margin-top: 28px; font: 400 22px/1.32 var(--font); text-wrap: balance; }
.landing .gate .gate-label { margin-top: 20px; color: var(--muted); font: 600 14px/1.25 var(--font); }
.landing .gate-field { height: 52px; margin: 8px 16px 12px; padding: 0 16px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); background: var(--raised); font: 400 22px/50px var(--font); letter-spacing: 2px; }
.landing .gate-button { display: grid; place-items: center; height: 52px; margin: 0 16px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); }
.landing .gate .gate-error { display: flex; align-items: center; gap: 10px; margin-top: 48px; font: 600 22px/1.25 var(--font); }
.landing .gate-error::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--danger-text); }
.landing .gate .gate-text { margin-top: 10px; color: var(--muted); font: 400 18px/1.5 var(--font); }
.landing .stranger .gate { animation: gate-arrives var(--dur-base) var(--ease); }
.landing .guest .gate { opacity: 0; animation: gate-opens 1s var(--ease); }
.landing .access:has([value="invite"]:checked) .guest .page { animation: invite-opens var(--dur-slow) var(--ease); }
.landing .access:has([value="link"]:checked) .guest .page { animation: link-opens var(--dur-slow) var(--ease); }
@keyframes gate-arrives { from { opacity: 0; } }
@keyframes gate-opens { 0%, 50% { opacity: 1; transform: none; } to { opacity: 0; transform: scale(1.06); } }
@keyframes invite-opens { from { opacity: 0; transform: scale(0.94); } }
@keyframes link-opens { from { opacity: 0; transform: scale(0.94); } }
@media (prefers-reduced-motion: reduce) {
  .landing .ways::before { transition: none; }
  .landing .door :is(.gate, .page) { animation: none !important; }
}
.landing .door figcaption { display: grid; gap: 2px; margin-bottom: 12px; padding-left: 7px; color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .door figcaption b { color: var(--fg); font: 600 15px/1.25 var(--font); }
.landing .outcome { display: flex; align-items: center; gap: 6px; color: var(--fg); font: 600 13px/1.5 var(--font); }
.landing .outcome svg { width: 16px; height: 16px; }
.landing .guest .outcome { color: var(--live-ink); }
@media (max-width: 359px) { .landing .rule { min-height: 4.5em; } }
@media (min-width: 900px) {
  .landing .access .tray { grid-template-columns: minmax(0, 5fr) auto auto; grid-template-rows: 1fr auto auto 1fr; justify-items: start; gap: 0 32px; padding: 40px; }
  .landing .ways { grid-area: 2 / 1; max-width: 26rem; }
  .landing .ways label { font-size: 16px; }
  .landing .rule { grid-area: 3 / 1; margin: var(--space-lg) 0 0; font-size: 22px; line-height: 1.4; text-align: left; }
  .landing .door { --zoom: 0.68; grid-row: 1 / -1; }
  .landing .door .device { padding: 10px; border-radius: 44px; }
  .landing .door .screen { border-radius: 34px; }
  .landing .door figcaption { padding-left: 10px; font-size: 15px; }
  .landing .door figcaption b { font-size: 17px; }
  .landing .outcome { font-size: 15px; }
}
@media (min-width: 1200px) {
  .landing .access .tray { column-gap: 48px; padding: 56px 64px 40px; }
  .landing .door { --zoom: 1.08; }
}
`;

// The groove is the input itself and the key is its thumb, so the whole 44px height can be dragged.
const SLIDER_KEY = "width: 44px; height: 38px; border: 0; border-radius: var(--radius-pill); background: radial-gradient(circle, var(--live) 0 3px, transparent 3.5px) var(--surface-3); box-shadow: var(--shadow-key), var(--shadow-1);";

const SLIDER_CSS = `
.landing input.slider { appearance: none; -webkit-appearance: none; display: block; width: 100%; max-width: none; height: 44px; min-height: 44px; margin: 0; padding: 0 3px; border: 0; border-radius: var(--radius-pill); background: color-mix(in srgb, #000000 8%, var(--surface-2)); box-shadow: var(--shadow-recess); cursor: grab; touch-action: pan-y; }
.landing input.slider:active { cursor: grabbing; }
.landing input.slider:focus { background-color: color-mix(in srgb, #000000 8%, var(--surface-2)); box-shadow: var(--shadow-recess); }
.landing input.slider::-webkit-slider-thumb { -webkit-appearance: none; ${SLIDER_KEY} }
.landing input.slider::-moz-range-thumb { ${SLIDER_KEY} }
@media (prefers-reduced-motion: no-preference) {
  .landing .shown input.slider::-webkit-slider-thumb { animation: slider-nudge 900ms var(--ease) 800ms; }
  .landing .shown input.slider::-moz-range-thumb { animation: slider-nudge 900ms var(--ease) 800ms; }
}
@keyframes slider-nudge { 35% { transform: translateX(14px); } }
`;

const REVEAL_CSS = `
.landing .reveal .tray { display: grid; justify-items: center; gap: var(--space-lg); padding: var(--space-md) 16px var(--space-lg); }
.landing .guest-phone { --zoom: 0.72; margin: 0; }
@media (min-width: 390px) { .landing .guest-phone { --zoom: 0.78; } }
.landing .guest-phone figcaption { margin: 0 0 var(--space-sm) 10px; color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .guest-phone .frame { width: 300px; height: 490px; }
.landing .guest-phone .page { --notice: 136px; }
.landing .guest-phone .notice { position: absolute; left: 12px; right: 12px; z-index: 1; height: calc(var(--notice) - 24px); margin-top: 12px; padding: 14px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--raised); transition: opacity var(--dur-fast) var(--ease); }
.landing .notice p { margin: 0; }
.landing .notice .notice-lead { font: 600 17px/1.3 var(--font); }
.landing .notice .notice-detail { margin-top: 4px; color: var(--muted); font: 400 14px/1.4 var(--font); }
.landing .guest-phone .photos { margin-top: 12px; transform: translateY(calc(var(--notice) - 12px)); transition: transform var(--dur-base) var(--ease); }
.landing .guest-phone [data-added-at] { opacity: 0; transform: scale(0.88); transition: opacity var(--dur-fast) var(--ease), transform var(--dur-fast) var(--ease); }
.landing .guest-phone [data-added-at]::after { content: ""; position: absolute; inset: 0; background: var(--print-white); opacity: 1; transition: opacity var(--dur-fast) var(--ease); }
.landing [data-revealed] .guest-phone .notice { opacity: 0; }
.landing [data-revealed] .guest-phone .photos { transform: none; }
.landing [data-revealed] .guest-phone [data-added-at] { opacity: 1; transform: none; transition-duration: var(--dur-develop); }
.landing [data-revealed] .guest-phone [data-added-at]::after { opacity: 0; transition-duration: var(--dur-develop); }
@media (prefers-reduced-motion: reduce) {
  .landing .guest-phone .photos { transition: none; }
  .landing .guest-phone [data-added-at] { transform: none; }
}
.landing .clock { width: 100%; max-width: 30rem; margin: 0; }
.landing .clock[hidden] { display: none; }
.landing p.clock { font: 400 18px/1.5 var(--font); text-wrap: pretty; }
.landing .clock-now { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-md); margin: 0; }
.landing .clock-time { font: 500 clamp(36px, 11vw, 54px)/1.1 var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -0.04em; white-space: nowrap; }
.landing .clock-day { color: var(--muted); font: 400 15px/1.5 var(--font); }
.landing .clock-label { margin: var(--space-sm) 0; color: var(--muted); font: 600 13px/1.25 var(--font); }
.landing .reveal input.slider { background-image: linear-gradient(to right, transparent calc(25px + (100% - 50px) * var(--reveal-point)), color-mix(in srgb, var(--live) 30%, transparent) 0); }
.landing .clock-mark { position: relative; margin: 0; padding: 14px 0 0 calc(25px + (100% - 50px) * var(--reveal-point)); font: 600 13px/1.5 var(--font); }
.landing .clock-mark::before { content: ""; position: absolute; top: 2px; left: calc(24px + (100% - 50px) * var(--reveal-point)); width: 2px; height: 10px; background: var(--live-ink); }
.landing .clock-mark span { display: block; width: max-content; max-width: 100%; margin-left: -2ch; }
@media (min-width: 900px) {
  .landing .reveal .tray { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); align-items: center; gap: 48px; padding: 48px 64px; }
  .landing .guest-phone { --zoom: 0.96; }
  .landing .guest-phone .frame { height: 540px; }
  .landing .clock { max-width: none; }
  .landing .clock-time { font-size: 90px; }
  .landing .clock-label { margin-top: var(--space-lg); }
}
`;

const PRICE_CSS = `
.landing main .pricing h2 { max-width: none; margin-bottom: var(--space-md); }
.landing .price-demo { display: grid; gap: var(--space-lg); margin: 48px 0 var(--space-lg); }
.landing .price-demo .tray { min-width: 0; margin: 0; padding: var(--space-md) 16px var(--space-lg); }
.landing :where(.price-demo) p { margin: 0; }
.landing .slider-label { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); }
.landing .price-demo .price-now { display: flex; justify-content: space-between; margin: var(--space-md) 0 var(--space-lg); color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .price-now > span { display: grid; }
.landing .price-now > span + span { text-align: right; }
.landing .price-now b { color: var(--fg); font: 500 clamp(36px, 12vw, 54px)/1.1 var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -0.05em; white-space: nowrap; }
.landing .doorway { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px 6px; margin: 0; padding: 0; list-style: none; }
.landing .doorway li { transition: opacity var(--dur-base) var(--ease), transform var(--dur-base) var(--ease); }
.landing .doorway .held { transition-duration: var(--dur-slow); }
.landing :is([data-scripted] .doorway li, .doorway li:last-child):not([data-in]) { opacity: 0; transform: scale(0.88); }
.landing [data-scripted] .doorway .held:not([data-in]) { transform: translateX(24px); }
@media (prefers-reduced-motion: reduce) { .landing [data-scripted] .doorway li:not([data-in]) { transform: none !important; } }
.landing .doorway :is(img, b) { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; box-shadow: var(--shadow-1); }
.landing .doorway b { display: grid; place-items: center; background: var(--raised); font: 500 15px/1 var(--mono); letter-spacing: -0.04em; }
.landing .doorway .held img { opacity: 0.5; }
.landing .doorway span { display: block; height: 22px; margin-top: 4px; overflow: hidden; color: var(--muted); font: 400 12px/22px var(--font); text-align: center; white-space: nowrap; }
.landing .doorway .held-tag { border-radius: var(--radius-button); background: var(--line); color: var(--fg); font: 500 12px/22px var(--mono); }
.landing .price-demo .door-says { min-height: 4.5em; margin: var(--space-md) 0 12px; font: 400 17px/1.5 var(--font); text-wrap: pretty; }
.landing .door-says[hidden] { display: none; }
.landing .lookers { display: flex; align-items: center; gap: 12px; padding-top: var(--space-md); border-top: 1px solid var(--hairline); color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .lookers span { display: flex; flex: none; }
.landing .lookers i { display: grid; place-items: center; width: 32px; height: 32px; margin-right: -8px; border-radius: 50%; background: var(--line); box-shadow: 0 0 0 2px var(--surface-2); color: var(--fg); font: 600 13px/1 var(--font); }
.landing .lookers i:last-child { margin-right: 0; }
.landing .price-demo .price-list { max-width: none; margin: 0; border-radius: var(--radius-control); }
.landing .price-list .title { display: flex; align-items: center; }
.landing .price-list .title::before { content: ""; width: 6px; height: 6px; margin-right: 10px; border-radius: 50%; background: var(--live); opacity: 0; transform: scale(0); transition: opacity var(--dur-fast) var(--ease), transform var(--dur-fast) var(--ease); }
.landing .price-list [aria-current] .title::before { opacity: 1; transform: none; }
.landing .price-list [aria-current] :is(.title, .price) { font-weight: 600; }
.landing .price-demo .price-over { margin-top: var(--space-md); color: var(--fg); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
@media (max-width: 389px) { .landing .price-demo .door-says { min-height: 6em; } }
@media (min-width: 1200px) { .landing .price-demo .door-says { min-height: 3em; } }
@media (min-width: 900px) {
  .landing .price-demo { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); align-items: stretch; }
  .landing .price-demo .tray { padding: 40px 48px; }
  .landing .price-demo .door-says { margin-top: var(--space-lg); }
  .landing .doorway { gap: 12px; }
  .landing .price-demo .price-over { margin-top: var(--space-lg); padding: 0 20px; }
}
`;

export const LANDING_DEMO_CSS = TRAY_CSS + ACCESS_CSS + SLIDER_CSS + REVEAL_CSS + PRICE_CSS;
