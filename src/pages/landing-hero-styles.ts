export const LANDING_HERO_CSS = `.landing .hero { --pad: max(80px, calc((100vw - 1280px) / 2)); display: grid; grid-template-columns: minmax(0, 1fr); overflow-x: clip; }
@media (max-width: 1199px) { .landing .hero { --pad: 48px; } }
@media (max-width: 719px) { .landing .hero { --pad: 20px; } }
.landing .band { padding: env(safe-area-inset-top) var(--pad) 0; background: var(--bg); color: var(--fg); border-bottom: 0; }
.landing .band h1 { margin: 12px 0 var(--space-md); color: var(--fg); font: 200 clamp(52px, 6.2vw, 90px)/1 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; overflow-wrap: normal; word-break: normal; hyphens: none; }
.landing .lead { margin: 0; max-width: 27rem; color: var(--muted); font: 400 18px/1.5 var(--font); text-wrap: pretty; }
.landing .hero .ctas { flex-direction: column; }
.landing .hero .ctas a.cta { gap: 10px; min-height: 52px; padding: 0 22px; border: 1px solid var(--accent); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); transition: none; }
.landing .hero .ctas a.cta svg { width: 20px; height: 20px; }
@media (prefers-color-scheme: light) { .landing .hero .ctas a.cta svg { color: var(--gold); } }
.landing .hero .ctas a.cta.ghost { border-color: var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); }
.landing .hero .ctas a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.landing .hero .ctas a.cta.ghost:hover { background: color-mix(in srgb, var(--fg) 6%, var(--raised)); border-color: var(--hairline); }
.landing .hero .ctas a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .hero-create { padding: 20px var(--pad) 0; }
.landing .hero-try { padding: var(--space-lg) var(--pad) 0; }
.scan { display: none; }
.landing[data-kind="birthday"] { --wrapper-cobalt: #6d2f7a; --wrapper-cobalt-deep: #4f1f59; }
.landing[data-kind="trip"] { --wrapper-cobalt: #b4532a; --wrapper-cobalt-deep: #8a3d1d; }
.landing[data-kind="work"] { --wrapper-cobalt: #1f6b4a; --wrapper-cobalt-deep: #14503a; }
.hero-tabs { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); width: 100%; max-width: 22rem; padding: 3px; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); }
.hero-tabs .key { position: absolute; inset: 3px auto 3px 3px; width: calc((100% - 6px) / 4); border-radius: var(--radius-pill); background: var(--surface-3); box-shadow: var(--shadow-key); transition: transform var(--dur-base) var(--ease); }
[data-kind="birthday"] .hero-tabs .key { transform: translateX(100%); }
[data-kind="trip"] .hero-tabs .key { transform: translateX(200%); }
[data-kind="work"] .hero-tabs .key { transform: translateX(300%); }
.hero-tabs label { position: relative; display: grid; place-items: center; min-height: 44px; margin: 0; border-radius: var(--radius-pill); color: var(--muted); font: 600 14px/1.2 var(--font); white-space: nowrap; cursor: pointer; }
.hero-tabs label:hover, .hero-tabs label:has(:checked) { color: var(--fg); }
.hero-tabs label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; }
.hero-tabs input[type="radio"] { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .hero-tabs .key { transition: none; } }
@media (forced-colors: active) { .hero-tabs .key { border: 2px solid Highlight; } }
.landing .hero-phone { display: grid; gap: var(--space-md); justify-items: start; padding: var(--space-lg) var(--pad) 0; }
.landing .pair { --zoom: 0.61; position: relative; display: grid; grid-template-columns: auto 1fr; width: 100%; isolation: isolate; }
@media (min-width: 360px) { .landing .pair { --zoom: 0.72; } }
@media (min-width: 390px) { .landing .pair { --zoom: 0.78; } }
.landing .device { width: fit-content; padding: 10px; border-radius: 44px; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), var(--shadow-2); color: var(--fg); }
.landing .device.phone { position: relative; z-index: 1; grid-area: 1 / 1; }
.landing .device.back { grid-area: 1 / 1 / 2 / -1; justify-self: end; transform: scale(0.93); transform-origin: right center; }
.landing .screen { position: relative; overflow: hidden; border-radius: 34px; background: var(--bg); }
.landing .frame { position: relative; width: 360px; height: 640px; overflow: hidden; zoom: var(--zoom); user-select: none; -webkit-user-select: none; }
.landing .device :is(#top, .top) { position: static; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 0; padding: 14px 20px 10px; border: 0; border-top: 6px solid var(--wrapper-cobalt); background: none; }
.landing .device :is(#top, .top)::before { content: ""; order: 1; flex-basis: 100%; }
.landing .device :is(#top, .top)::after { content: none; }
.landing .device :is(#top, .top) > :is(h1, b) { flex: 1 1 0; min-width: 0; margin: 0; overflow: hidden; color: var(--fg); font: 600 19px/1.25 var(--font); letter-spacing: -0.01em; white-space: nowrap; text-overflow: ellipsis; }
.landing .device :is(#dateline, .dateline) { order: 2; margin: 0; color: var(--muted); font: 400 14px/18px var(--font); }
.landing .device .live-dot { margin: 0 4px 0 6px; }
.landing .device :is(#dateline, .dateline)::after { content: none; }
.landing .device :is(#counter, .counter) { order: 4; min-width: 0; color: var(--fg); font: 500 14px/18px var(--mono); font-variant-numeric: tabular-nums; }
.landing .device .count-word { font-size: 14px; line-height: 18px; }
.landing .device :is(#tabs, .track) { display: flex; gap: 0; width: fit-content; max-width: none; margin: 2px 16px 0; padding: 3px; overflow: visible; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); -webkit-mask-image: none; mask-image: none; }
.landing .device :is(#tabs, .track)::after { content: none; }
.landing .device .tab { display: inline-flex; align-items: center; min-height: 38px; padding: 0 14px; border-radius: var(--radius-pill); background: transparent; box-shadow: none; color: var(--muted); font: 600 14px/1.25 var(--font); }
.landing .device .tab[aria-pressed="true"] { background: var(--surface-3); box-shadow: var(--shadow-key); color: var(--fg); }
.landing .device .tab[aria-pressed="true"]::before { content: ""; display: block; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--live); }
.landing .challenges { padding: 2px 0 12px; overflow: hidden; }
.landing .challenges p { margin: 0 20px 8px; color: var(--muted); font: 600 14px/1.25 var(--font); }
.landing .challenges ul { display: flex; gap: 8px; width: max-content; margin: 0; padding: 0 16px; list-style: none; }
.landing .challenges li { display: flex; align-items: center; gap: 10px; width: 188px; height: 52px; padding: 0 12px; border: 1px solid var(--hairline); border-radius: var(--radius-control); background: var(--raised); color: var(--fg); }
.landing .challenges svg { flex: none; width: 22px; height: 22px; color: var(--muted); }
.landing .challenges b { font: 600 14px/1.25 var(--font); text-wrap: balance; }
.landing .device .hello { margin: 0; padding: 14px 20px 16px; color: var(--fg); font: 400 19px/1.32 var(--font); letter-spacing: -0.01em; text-wrap: balance; }
.landing .device .hello::before { content: "“"; } .landing .device .hello::after { content: "”"; }
.landing .device :is(#grid, .photos) { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.landing .device :is(#grid, .photos) figure { position: relative; aspect-ratio: 1; overflow: hidden; background: var(--line); content-visibility: visible; }
.landing .device :is(#grid, .photos) img { display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .device .arrived img { animation: hero-develop var(--dur-develop) var(--ease); }
.landing .device .arrived::after { content: ""; position: absolute; inset: 0; background: var(--print-white); opacity: 0; animation: hero-bleach var(--dur-develop) ease-out; }
.landing .device .dealt img { animation: hero-deal var(--dur-base) var(--ease) calc(var(--i) * 26ms) backwards; }
@keyframes hero-deal { from { opacity: 0; transform: translateY(16px) scale(0.94); } }
[data-switching] { view-transition-name: none; }
[data-switching] .device.phone { view-transition-name: hero-front; }
[data-switching] .device.back { view-transition-name: hero-back; }
[data-switching]::view-transition { pointer-events: none; }
::view-transition-old(hero-front), ::view-transition-old(hero-back) { animation: none; mix-blend-mode: normal; }
::view-transition-new(hero-front), ::view-transition-new(hero-back) { animation: hero-change var(--dur-fast) ease-out; mix-blend-mode: normal; }
@keyframes hero-change { from { opacity: 0; } }
@keyframes hero-develop { from { opacity: 0; transform: scale(0.88); } }
@keyframes hero-bleach { from { opacity: 0.9; } }
.landing .device :is(#bar, .bar) { position: absolute; inset: auto 0 0; display: grid; place-items: center; max-width: none; padding: 10px 16px 16px; border-top: 1px solid var(--hairline); background: var(--material); -webkit-backdrop-filter: none; backdrop-filter: none; }
.landing .device :is(#add, .shutter) { position: relative; display: grid; place-items: center; width: 72px; height: 72px; min-height: 72px; padding: 0; border: 0; border-radius: 50%; background: var(--gold); box-shadow: var(--shadow-add); color: var(--on-gold); }
.landing .device :is(#add, .shutter) svg { width: 28px; height: 28px; stroke-width: 2; }
.landing .device button#add::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; }
.landing .device button#add:focus-visible { outline: 3px solid var(--fg); outline-offset: 3px; }
.landing .device.phone #add { transition: transform 0.1s; }
.landing .device.phone #add:active { transform: scale(0.94); filter: brightness(0.85); }
@media (prefers-reduced-motion: reduce) { .landing .device.phone #add:active { transform: none; } }
.landing .tap-hint { position: absolute; left: 50%; bottom: 112px; margin: 0; padding: 12px 18px; border-radius: var(--radius-pill); background: var(--toast-material); box-shadow: var(--shadow-2); color: var(--fg); font: 600 16px/20px var(--font); white-space: nowrap; transform: translateX(-50%); }
.landing .picker-scrim { position: absolute; inset: 0; z-index: 3; background: var(--scrim); opacity: 0; pointer-events: none; transition: opacity var(--dur-base) var(--ease); }
.landing .picker { position: absolute; inset: auto 0 0; z-index: 3; visibility: hidden; padding: 12px 16px 20px; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--raised); box-shadow: var(--shadow-sheet); color: var(--fg); transform: translateY(100%); transition: transform var(--dur-sheet) var(--ease-sheet), visibility 0s var(--dur-sheet); }
.landing [data-picking] .picker { visibility: visible; transform: none; transition-delay: 0s; }
.landing [data-picking] .picker-scrim { opacity: 1; pointer-events: auto; }
.landing .picker-head { display: flex; align-items: center; justify-content: space-between; }
.landing .picker-head p { margin: 0; font: 600 22px/1.25 var(--font); }
.landing .picker button { margin: 0; }
.landing .picker button:focus-visible { outline: 3px solid var(--fg); outline-offset: 3px; }
.landing .picker .picker-close { display: grid; place-items: center; width: calc(44px / var(--zoom)); height: calc(44px / var(--zoom)); margin-right: -16px; padding: 0; border: 0; background: transparent; color: var(--muted); }
.landing .picker-close svg { width: 26px; height: 26px; }
.landing .picker-photos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.landing .picker-photos button { min-height: 0; padding: 0; border: 0; border-radius: 0; background: var(--line); aspect-ratio: 1; }
.landing .picker-photos img { display: block; width: 100%; height: 100%; object-fit: cover; }
@media (hover: hover) { .landing .picker-photos button:hover { opacity: 0.86; } }
.landing .picker .own { width: 100%; min-height: calc(44px / var(--zoom)); margin-top: 16px; font-size: 18px; }
.landing .picker .own-note { margin: 10px 0 0; color: var(--muted); font: 400 16px/1.4 var(--font); text-align: center; }
.landing .device-link { position: absolute; inset: 0; border-radius: 44px; }
.landing .device-link:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
.landing .owner { grid-area: 2 / 1; justify-self: start; margin: var(--space-md) 0 0 10px; color: var(--muted); font: 400 13px/1.5 var(--font); white-space: nowrap; }
.landing .back-owner { grid-area: 2 / 1 / 3 / -1; justify-self: end; margin-right: 10px; }
#hero-news { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 719px) {
  .landing .device.phone { transition: transform var(--dur-slow) var(--ease-sheet); }
  .landing [data-showing="back"] .device.phone { transform: translateX(-84%); }
}
@media (max-width: 719px) and (prefers-reduced-motion: reduce) {
  .landing .device.phone { transition: opacity var(--dur-fast) ease-out; }
  .landing [data-showing="back"] .device.phone { transform: none; opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .landing .device .arrived img { animation-name: arrive; }
  .landing .device .dealt img { animation: none; }
  .landing .device .arrived::after { animation: none; }
  .landing .picker { opacity: 0; transform: none; transition: opacity var(--dur-fast) ease-out, visibility 0s var(--dur-fast); }
  .landing [data-picking] .picker { opacity: 1; }
}
@media (min-width: 600px) { .landing .hero .ctas { flex-direction: row; } }
@media (min-width: 720px) {
  .landing .pair { grid-template-columns: auto auto; justify-content: start; column-gap: var(--space-xl); }
  .landing .device.back { grid-area: 1 / 2; align-self: end; transform: none; zoom: 0.93; }
  .landing .back-owner { grid-area: 2 / 2; justify-self: start; }
}
@media (min-width: 900px) {
  .landing .hero { grid-template-columns: var(--pad) max-content minmax(0, 1fr) calc((100% - 2 * var(--pad)) * 7 / 12) var(--pad); grid-template-rows: 70fr auto auto 30fr; }
  .landing .band { display: flex; flex-direction: column; grid-area: 1 / 1 / 2 / -1; }
  .landing .hero-text { width: calc((100% - 24px) * 5 / 12); margin-top: auto; }
  .landing .hero-create { grid-area: 2 / 2; padding: var(--space-xl) 0 0; }
  .landing .hero-try { grid-area: 3 / 2 / 4 / 4; padding: var(--space-sm) 0 0; }
  .landing .hero-phone { grid-area: 1 / 4 / 5 / 5; gap: var(--space-lg); align-content: center; justify-items: end; padding: calc(60px + var(--space-lg)) 0 0 24px; }
  .landing .pair { --zoom: 0.56; width: auto; column-gap: 24px; }
  .landing .frame { height: 700px; }
  .landing .hero-tabs { justify-self: center; }
  .scan { display: flex; grid-area: 4 / 2 / 5 / 4; align-self: start; align-items: center; gap: var(--space-md); width: fit-content; margin-top: var(--space-xl); color: var(--muted); font: 400 13px/1.5 var(--font); text-decoration: none; }
  .scan:hover { color: var(--fg); }
  .scan:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
  .scan-qr { flex: none; width: 5rem; line-height: 0; background: #fff; padding: 6px; border-radius: var(--radius-control); box-shadow: var(--shadow-1); }
  .scan-qr :is(svg, img) { display: block; width: 100%; height: auto; }
}
@media (min-width: 1040px) { .landing .pair { --zoom: 0.66; } }
@media (min-width: 1200px) {
  .landing .pair { --zoom: 0.74; column-gap: var(--space-xl); }
  .landing .hero-try { grid-area: 2 / 3; padding: var(--space-xl) 0 0 var(--space-sm); }
}
@media (min-width: 1360px) { .landing .pair { --zoom: 0.84; } }`;
