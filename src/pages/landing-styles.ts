export const LANDING_CSS = `
body.landing { --pad: max(var(--space-md), calc((100% - 60rem) / 2 + var(--space-md))); --house-curve: cubic-bezier(0.165, 0.84, 0.44, 1); max-width: none; padding: 0; }
body.landing > footer, .landing main > :is(.chat, .pricing, .faq) { margin-inline: var(--pad); }
.landing main { --pad: max(80px, calc((100vw - 1280px) / 2)); }
@media (max-width: 1199px) { .landing main { --pad: 48px; } }
@media (max-width: 719px) { .landing main { --pad: 20px; } }
.landing .brand { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); height: 60px; }
.landing .brand a { display: inline-flex; align-items: center; min-height: 44px; margin-right: -14px; padding: 0 14px; border-radius: var(--radius-control); color: var(--muted); font: 550 15px/1 var(--font); letter-spacing: -0.011em; text-decoration: none; transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease); }
@media (hover: hover) { .landing .brand a:hover { background: var(--surface-2); color: var(--fg); } }
.landing .brand a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .hero { --pad: max(80px, calc((100vw - 1280px) / 2)); display: grid; grid-template-columns: minmax(0, 1fr); overflow-x: clip; }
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
.hero-tabs { display: flex; justify-content: center; width: fit-content; max-width: 100%; padding: 3px; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); }
.hero-tabs button { min-height: 44px; padding: 0 16px; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--muted); font: 600 14px/1.2 var(--font); letter-spacing: normal; text-transform: none; }
.hero-tabs button:hover { color: var(--fg); }
.hero-tabs button[aria-pressed="true"] { background: var(--surface-3); box-shadow: var(--shadow-key); color: var(--fg); }
.hero-tabs button[aria-pressed="true"]::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--live); vertical-align: 1px; }
.hero-tabs button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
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
.landing .device .hello { margin: 0; padding: 16px 20px 18px; color: var(--fg); font: 400 21px/1.32 var(--font); letter-spacing: -0.01em; text-wrap: balance; }
.landing .device .hello::before { content: "“"; } .landing .device .hello::after { content: "”"; }
.landing .device :is(#grid, .photos) { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.landing .device :is(#grid, .photos) figure { position: relative; aspect-ratio: 1; overflow: hidden; background: var(--line); content-visibility: visible; }
.landing .device :is(#grid, .photos) img { display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .device .arrived img { animation: hero-develop var(--dur-develop) var(--ease); }
.landing .device .arrived::after { content: ""; position: absolute; inset: 0; background: var(--print-white); opacity: 0; animation: hero-bleach var(--dur-develop) ease-out; }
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
  .scan-qr svg { width: 100%; height: auto; }
}
@media (min-width: 1040px) { .landing .pair { --zoom: 0.66; } }
@media (min-width: 1200px) {
  .landing .pair { --zoom: 0.74; column-gap: var(--space-xl); }
  .landing .hero-try { grid-area: 2 / 3; padding: var(--space-xl) 0 0 var(--space-sm); }
}
@media (min-width: 1360px) { .landing .pair { --zoom: 0.84; } }
.landing ::selection { background: color-mix(in srgb, var(--gold) 30%, transparent); }
.landing .ctas { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
a.cta { display: inline-flex; justify-content: center; align-items: center; min-height: 48px; padding: 0 24px; border: 1px solid var(--wrapper-cobalt); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; transition: background 0.15s; }
a.cta:hover { background: var(--wrapper-cobalt-deep); border-color: var(--wrapper-cobalt-deep); }
.landing a.cta.ghost { background: transparent; color: var(--link); }
.landing a.cta.ghost:hover { background: color-mix(in srgb, var(--wrapper-cobalt) 18%, transparent); }
.landing main h2 { margin: 0 0 var(--space-md); color: var(--fg); font: 600 32px/1.02 var(--font); letter-spacing: -0.045em; text-transform: none; white-space: pre-line; text-wrap: balance; }
@media (min-width: 900px) { .landing main h2 { font-size: clamp(32px, 3.61vw, 52px); } }
.landing main > section { margin-top: 112px; }
@media (min-width: 900px) { .landing main > section { margin-top: 160px; } }
.landing section.fade { opacity: 0; }
.landing section.fade :is(h2, .stage, .tile-grid) { opacity: 0; transform: translateY(16px); }
.landing section.fade.shown { opacity: 1; }
.landing section.fade.shown :is(h2, .stage, .tile-grid) { opacity: 1; transform: none; transition: opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease); }
.landing section.fade.shown :is(.stage, .tile-grid) { transition-delay: 70ms; }
@media (prefers-reduced-motion: reduce) { .landing section.fade :is(h2, .stage, .tile-grid) { transform: none; } }
.landing .split { display: grid; padding-inline: var(--pad); grid-template-areas: "title" "text" "stage"; }
.landing .split > h2 { grid-area: title; margin: 0; }
.landing .split > p { grid-area: text; max-width: 34rem; margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font); letter-spacing: -0.012em; text-wrap: pretty; }
.landing .stage { grid-area: stage; display: grid; place-items: center; margin-top: 56px; padding: 48px var(--space-lg); overflow: clip; border-radius: 16px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--hairline); color: var(--fg); }
.landing .stage.raised { box-shadow: inset 0 0 0 1px var(--hairline), var(--shadow-2); }
.landing .screen-show .stage { margin-inline: calc(-1 * var(--pad)); border-radius: 0; background: var(--photo-ground); box-shadow: none; color: #e8e8e8; }
.landing .how .stage { padding: 0; overflow: visible; background: none; box-shadow: none; }
.landing .steps { counter-reset: step; display: grid; gap: var(--space-md); width: 100%; margin: 0; padding: 0; list-style: none; }
.landing .steps li { counter-increment: step; display: grid; grid-template-columns: 6rem 1fr; grid-template-rows: auto 1fr; column-gap: var(--space-md); align-items: start; padding: var(--space-md); border-radius: 16px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--hairline); }
.landing .steps li::before { content: counter(step, decimal-leading-zero); grid-column: 2; grid-row: 1; color: var(--faint); font: 500 13px/1.2 var(--mono); font-variant-numeric: tabular-nums; }
.landing .steps .mini { grid-column: 1; grid-row: 1 / 3; }
.landing .step-text { grid-column: 2; grid-row: 2; margin: var(--space-sm) 0 0; color: var(--fg); font: 600 17px/1.25 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
.landing .steps .mini, .landing .mini.single { box-shadow: var(--shadow-2); }
.landing .mini.single { width: 12.5rem; }
.mini { position: relative; display: flex; flex-direction: column; justify-content: flex-end; width: 100%; aspect-ratio: 9 / 16; border: 4px solid #1f1f1f; border-radius: 20px; background: var(--bg); overflow: hidden; color: var(--fg); font: 450 0.75rem/1.2 var(--font); letter-spacing: -0.006em; text-align: left; }
.mini-band { position: absolute; top: 0; left: 0; right: 0; z-index: 1; padding: 6px var(--space-sm) var(--space-sm); background: var(--material); border-top: 4px solid var(--wrapper-cobalt); color: var(--fg); font: 650 0.75rem/1.2 var(--font); letter-spacing: -0.024em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini-grid { position: absolute; top: 2.25rem; left: 0; right: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.mini-grid img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.mini-grid .landed { outline: 3px solid var(--gold); outline-offset: -3px; }
.mini-dim { position: absolute; inset: 0; z-index: 1; background: var(--scrim); }
.mini-sheet { position: relative; z-index: 2; display: grid; gap: var(--space-sm); padding: 20px var(--space-sm) var(--space-sm); border-radius: 28px 28px 0 0; background: var(--raised); color: var(--fg); box-shadow: var(--shadow-sheet); }
.mini-field { padding: var(--space-sm) 10px; border: 1px solid var(--hairline-strong); border-radius: 8px; background: var(--surface-2); color: var(--fg); font-weight: 450; }
.mini-btn { padding: var(--space-sm); border-radius: 8px; background: var(--accent); color: var(--accent-fg); font-weight: 550; text-align: center; }
.mini-option { padding: var(--space-sm); border-top: 1px solid var(--hairline); font-weight: 450; }
.mini-option:first-child { border-top: 0; }
.mini-shutter { position: relative; z-index: 2; flex: none; align-self: center; width: 2.5rem; height: 2.5rem; margin: var(--space-sm); border-radius: 50%; background: var(--gold); box-shadow: var(--shadow-add); }
.mini-shutter::before, .mini-shutter::after { content: ""; position: absolute; left: 50%; top: 50%; width: 40%; height: 2px; border-radius: 1px; background: var(--on-gold); transform: translate(-50%, -50%); }
.mini-shutter::after { transform: translate(-50%, -50%) rotate(90deg); }
.mini-notes { position: absolute; top: 2.25rem; left: 0; right: 0; display: grid; gap: var(--space-sm); padding: var(--space-sm); }
.mini-notes p { display: flex; align-items: center; gap: var(--space-sm); margin: 0; padding: var(--space-sm); background: var(--raised); color: var(--fg); border-radius: 12px; box-shadow: inset 0 0 0 1px var(--hairline); }
.mini-voice { width: 4rem; height: 0.5rem; border-radius: var(--radius-pill); background: var(--wrapper-cobalt); }
.mini-lock { position: absolute; inset: 0; z-index: 2; display: grid; place-items: center; padding: var(--space-md); color: #e8e8e8; font: 600 0.875rem/1.2 var(--font); letter-spacing: -0.02em; text-align: center; }
.mini-viewer { background: var(--photo-ground); color: #e8e8e8; }
.mini-viewer img { flex: 1; min-height: 0; width: 100%; object-fit: contain; }
.mini-viewer-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); padding: var(--space-sm); font: 600 0.75rem/1.2 var(--font); }
.mini-viewer-bar b { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; }
.mini-viewer-bar .mini-pill { flex: none; white-space: nowrap; }
.mini-notes b { flex: none; white-space: nowrap; font-weight: 600; }
.mini-pill { display: inline-flex; align-items: center; gap: var(--space-xs); padding: 6px 10px; border: 0; border-radius: var(--radius-pill); background: rgba(255, 255, 255, 0.1); color: #b4b4b4; font: 550 0.625rem/1 var(--font); }
.mini-pill svg { width: 12px; height: 12px; }
.landing .slide-frame { position: relative; display: block; width: 100%; max-width: 32rem; aspect-ratio: 16 / 9; border-radius: 8px; background: var(--photo-ground); overflow: hidden; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08); }
.landing .slide-frame img { display: block; width: 100%; height: 100%; object-fit: contain; }
.landing .slide-corner { position: absolute; left: var(--space-sm); bottom: var(--space-sm); display: flex; align-items: center; gap: var(--space-sm); max-width: 70%; padding: var(--space-xs) var(--space-sm) var(--space-xs) var(--space-xs); border-top: 3px solid var(--wrapper-cobalt); border-radius: 8px; background: #1f1f1f; color: #e8e8e8; font: 600 0.625rem/1.2 var(--font); letter-spacing: -0.01em; }
.landing .slide-qr { flex: none; width: 3rem; line-height: 0; background: #fff; padding: 3px; border-radius: 4px; }
.landing .slide-qr svg { width: 100%; height: auto; }
.landing .tent-stack { display: grid; width: 100%; max-width: 24rem; }
.landing .tent-stack > * { grid-area: 1 / 1; }
.landing .qr-card { justify-self: end; align-self: start; display: grid; justify-items: center; gap: var(--space-xs); width: 7.5rem; margin-right: var(--space-lg); padding: var(--space-sm); background: #ffffff; color: #1b1b1b; border-top: 4px solid var(--wrapper-cobalt); border-radius: 8px; box-shadow: var(--shadow-2); transform: rotate(6deg); font: 600 0.625rem/1.2 var(--font); letter-spacing: -0.01em; text-align: center; }
.landing .qr-card-code { width: 100%; line-height: 0; }
.landing .qr-card-code svg { width: 100%; height: auto; }
.landing .tent { position: relative; container-type: inline-size; display: flex; align-items: center; gap: 4cqw; align-self: end; margin-top: 4.5rem; padding: var(--space-md); background: #ffffff; color: #1b1b1b; border-top: 6px solid var(--wrapper-cobalt); border-radius: 8px; box-shadow: var(--shadow-2); font-family: var(--font); }
.landing .tent-qr { flex: none; width: 34%; line-height: 0; }
.landing .tent-qr svg { width: 100%; height: auto; }
.landing .tent-text { flex: 1; min-width: 0; }
.landing .tent h3 { margin: 0; color: #1b1b1b; font: 600 1.125rem/1.1 var(--font); letter-spacing: -0.03em; text-wrap: balance; }
.landing .tent p { margin: var(--space-xs) 0 0; font-size: 0.75rem; }
.landing .tent .tent-how { font-weight: 550; }
.landing .tent .tent-url { font: 500 0.625rem/1.3 var(--mono); overflow-wrap: anywhere; }
.landing .tent .tent-url span { display: block; color: #666666; font: 400 0.625rem/1.3 var(--font); }
.landing .tiles > h2 { margin-inline: var(--pad); }
.landing .tile-grid { display: grid; gap: var(--space-md); margin: 56px var(--pad) 0; }
@media (min-width: 600px) { .landing .tile { min-height: 13rem; } }
.landing .tile { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-sm); padding: var(--space-lg); border-radius: 16px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--hairline); color: var(--fg); text-decoration: none; transition: background-color var(--dur-fast) var(--ease); }
.landing .tile h3 { margin: 0; color: var(--fg); font: 600 17px/1.2 var(--font); letter-spacing: -0.02em; white-space: pre-line; }
.landing .tile p { margin: 0; color: var(--muted); font: 400 15px/1.5 var(--font); letter-spacing: -0.006em; }
.landing .tile.link { padding-bottom: 88px; }
@media (hover: hover) { .landing .tile.link:hover { background: var(--surface-2); } }
.landing .tile.link:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .tile-arrow { position: absolute; right: var(--space-lg); bottom: var(--space-lg); display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: none; color: var(--faint); }
.landing .tile-arrow svg { width: 20px; height: 20px; transition: transform var(--dur-fast) var(--ease); }
.landing .tile.link:is(:hover, :focus-visible) .tile-arrow svg { transform: translateX(4px); }
@media (min-width: 600px) and (max-width: 899px) { .landing .tile-grid { grid-template-columns: repeat(2, 1fr); } }
@media (min-width: 600px) {
  .landing .steps { grid-template-columns: repeat(3, 1fr); }
  .landing .steps li { grid-template-columns: 1fr; grid-template-rows: auto auto 1fr; }
  .landing .steps .mini { grid-column: 1; grid-row: 1; justify-self: center; max-width: 9rem; }
  .landing .steps li::before { grid-column: 1; grid-row: 2; margin-top: var(--space-md); }
  .landing .step-text { grid-column: 1; grid-row: 3; }
}
@media (min-width: 900px) {
  .landing .tile-grid { grid-template-columns: repeat(4, 1fr); }
}
.landing .chat-points { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; }
.landing .chat-points li { padding: var(--space-md) 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 15px/1.5 var(--font); letter-spacing: -0.006em; text-wrap: pretty; }
.landing .pricing > p { max-width: 34rem; margin: 0; color: var(--muted); font: 400 18px/1.5 var(--font); letter-spacing: -0.012em; text-wrap: pretty; }
.landing .price-list { max-width: 40rem; margin: var(--space-lg) 0 var(--space-md); padding: 0; list-style: none; border-radius: 16px; background: var(--raised); box-shadow: inset 0 0 0 1px var(--hairline); }
.landing .price-list li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 56px; padding: 16px 20px; color: var(--fg); font: 500 15px/1.2 var(--font); letter-spacing: -0.006em; }
.landing .price-list li + li { border-top: 1px solid var(--hairline); }
.landing .price-list .price { color: var(--fg); font: 500 15px/1.2 var(--mono); font-variant-numeric: tabular-nums; }
.landing .pricing > :is(.price-features, .price-note) { max-width: 40rem; color: var(--muted); font: 400 13px/1.45 var(--font); }
.landing .pricing > .price-features { margin-bottom: var(--space-sm); }
.landing .paid-mark { display: flex; align-items: center; width: fit-content; height: 22px; margin-bottom: var(--space-sm); padding: 0 8px; border-radius: 6px; background: var(--surface-2); color: var(--muted); font: 550 12px/1 var(--font); letter-spacing: normal; text-transform: none; }
.landing .faq details + details { border-top: 1px solid var(--hairline); }
.landing .faq summary { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 56px; padding: var(--space-sm) 0; color: var(--fg); font: 550 17px/1.3 var(--font); letter-spacing: -0.02em; cursor: pointer; list-style: none; }
.landing .faq summary::-webkit-details-marker { display: none; }
.landing .faq summary::after { content: ""; flex: none; width: 8px; height: 8px; margin-right: 4px; border-right: 2px solid var(--faint); border-bottom: 2px solid var(--faint); transform: rotate(45deg); transition: transform var(--dur-base) var(--ease); }
.landing .faq details[open] summary::after { transform: rotate(-135deg); }
.landing .faq summary:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .faq p { max-width: 40rem; margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font); letter-spacing: -0.006em; text-wrap: pretty; }
.landing .closing { display: flex; flex-direction: column; align-items: center; padding-inline: var(--pad); background: var(--bg); color: var(--fg); text-align: center; }
.landing main .closing h2 { max-width: 40rem; margin: 0 0 32px; color: var(--fg); font: 600 clamp(36px, 5vw, 72px)/0.96 var(--font); letter-spacing: -0.045em; text-transform: none; }
.landing .closing .ctas { justify-content: center; }
.landing :is(.closing, .sticky-bar) a.cta { min-height: 52px; padding: 0 24px; border: 1px solid var(--accent); border-radius: 14px; background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); letter-spacing: -0.011em; transition: background-color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease); }
.landing :is(.closing, .sticky-bar) a.cta.ghost { border-color: var(--hairline); background: var(--surface-2); color: var(--fg); }
.landing :is(.closing, .sticky-bar) a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.landing :is(.closing, .sticky-bar) a.cta.ghost:hover { background: color-mix(in srgb, var(--fg) 10%, var(--surface-2)); border-color: var(--hairline); }
.landing :is(.closing, .sticky-bar) a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
@media (max-width: 599px) { .landing .closing .ctas { flex-direction: column; align-self: stretch; } }
body.landing > footer { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-lg); margin-top: 48px; padding: var(--space-lg) 0 calc(var(--space-lg) + env(safe-area-inset-bottom)); border-top: 1px solid var(--hairline); }
body.landing > footer .wordmark { margin-right: auto; }
body.landing > footer a { display: inline-flex; align-items: center; min-height: 44px; color: var(--muted); font: 500 14px/1 var(--font); text-decoration: none; transition: color var(--dur-fast) var(--ease); }
@media (hover: hover) { body.landing > footer a:hover { color: var(--fg); } }
body.landing > footer a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: 4px; }
body.landing > footer small { flex-basis: 100%; color: var(--faint); font: 400 13px/1.45 var(--font); }
.sticky-bar { display: none; }
@media (max-width: 37.4375rem) {
  .sticky-bar:not([hidden]) { position: fixed; left: 0; right: 0; bottom: 0; z-index: 4; display: flex; gap: var(--space-sm); padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline); }
  .landing .sticky-bar a.cta { flex: 1; padding: 0 var(--space-sm); white-space: nowrap; }
}
@media (prefers-reduced-motion: reduce) { a.cta, .landing .tile-arrow svg { transition: none; } .landing .tile.link:is(:hover, :focus-visible) .tile-arrow svg { transform: none; } }
@media (min-width: 900px) {
  .landing .split { grid-template-columns: repeat(12, 1fr); column-gap: 24px; grid-template-areas: none; }
  .landing .split > h2 { grid-column: 1 / span 7; grid-row: 1; align-self: end; }
  .landing .split > p { grid-column: 9 / -1; grid-row: 1; align-self: end; max-width: none; margin: 0; }
  .landing .stage { grid-column: 1 / -1; grid-row: 2; padding: 64px 48px; }
  .landing .how .stage { padding: 0; }
  .landing .steps .mini { max-width: 11rem; }
  .landing .mini.single { width: 13rem; }
  .landing .chat-points { grid-template-columns: repeat(3, 1fr); column-gap: 24px; }
}
`;
