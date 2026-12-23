export const LANDING_HERO_CSS = `.landing .hero { --pad: max(80px, calc((100vw - 1280px) / 2)); display: grid; grid-template-columns: minmax(0, 1fr); overflow-x: clip; }
@media (max-width: 1199px) { .landing .hero { --pad: 48px; } }
@media (max-width: 719px) { .landing .hero { --pad: 20px; } }
.landing .band { padding: env(safe-area-inset-top) var(--pad) 0; background: var(--bg); color: var(--fg); border-bottom: 0; }
.landing .band h1 { margin: 12px 0 var(--space-md); color: var(--fg); font: 200 clamp(52px, 6.2vw, 90px)/1 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; overflow-wrap: normal; word-break: normal; hyphens: none; }
@media (max-width: 719px) { .landing .band h1 { margin-right: calc(-1 * var(--pad)); } }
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
.landing .hero-price { margin: 0; padding: var(--space-sm) var(--pad) 0; color: var(--muted); font: 400 15px/1.5 var(--font); }
.landing .hero-price span { white-space: nowrap; }
.landing .hero-try { padding: var(--space-lg) var(--pad) 0; }
.scan { display: none; }
.landing[data-kind="birthday"] { --wrapper-cobalt: #6d2f7a; --wrapper-cobalt-deep: #4f1f59; }
.landing[data-kind="trip"] { --wrapper-cobalt: #b4532a; --wrapper-cobalt-deep: #8a3d1d; }
.landing[data-kind="race"] { --wrapper-cobalt: #c2335f; --wrapper-cobalt-deep: #8f2347; }
.landing[data-kind="conference"] { --wrapper-cobalt: #2b2f38; --wrapper-cobalt-deep: #14161b; }
.landing[data-kind="street"] { --wrapper-cobalt: #1f4fd8; --wrapper-cobalt-deep: #163a9e; }
.landing[data-kind="work"] { --wrapper-cobalt: #1f6b4a; --wrapper-cobalt-deep: #14503a; }
.landing .hero-play { --tall: 100vh; --wide: 35rem; min-width: 0; padding: var(--space-md) var(--pad) 0; }
@supports (height: 1svh) { .landing .hero-play { --tall: 100svh; } }
.hero-kinds { display: flex; gap: 20px; margin: 0 calc(-1 * var(--pad)); padding: 0 var(--pad); overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 40px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 40px), transparent); }
.hero-kinds[hidden] { display: none; }
.hero-tabs { display: flex; gap: 20px; }
.hero-tabs label { position: relative; display: grid; place-items: center; min-height: 48px; margin: 0; color: var(--muted); font: 300 30px/1 var(--font-display); white-space: nowrap; cursor: pointer; }
.hero-tabs label::after { content: ""; position: absolute; inset: auto 0 5px; height: 2px; background: var(--fg); transform: scaleX(0); transform-origin: left; transition: transform var(--dur-base) var(--ease); }
.hero-tabs label:hover, .hero-tabs label:has(:checked) { color: var(--fg); }
.hero-tabs label:has(:checked)::after { transform: none; }
.hero-tabs label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: -2px; }
.hero-tabs input[type="radio"] { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.landing .hero-typed { flex: 0 0 12.5rem; min-width: 0; min-height: 44px; height: 44px; margin: 0 20px 0 0; padding: 2px 0 0; border: 0; border-bottom: 1px solid var(--faint); border-radius: 0; background: none; box-shadow: none; color: var(--fg); font: 300 30px/1 var(--font-display); caret-color: var(--gold); }
.landing .hero-typed::placeholder { color: var(--muted); opacity: 1; }
.landing .hero-typed:focus { background: none; }
.landing .hero-typed:focus-visible { outline: none; border-bottom-color: var(--fg); box-shadow: 0 1px 0 var(--fg); }
.landing .table { --unit: calc(100cqw / 110); --full: calc(20 * var(--unit)); position: relative; width: 100%; max-width: var(--wide); aspect-ratio: 110 / 100; margin: var(--space-xs) auto 0; container-type: inline-size; isolation: isolate; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
.landing .sketches { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke: var(--faint); stroke-width: 0.28; stroke-linecap: round; pointer-events: none; }
.landing .sketches g { opacity: 0; transition: opacity var(--dur-base) var(--ease); }
.landing [data-shape="wedding"] .sketch-wedding, .landing [data-shape="birthday"] .sketch-birthday, .landing [data-shape="race"] .sketch-race, .landing [data-shape="conference"] .sketch-conference, .landing [data-shape="street"] .sketch-street, .landing [data-shape="trip"] .sketch-trip, .landing [data-shape="work"] .sketch-work { opacity: 1; }
.landing .table :is(.snap, #add) { --unit: calc(100cqw / 110); --full: calc(20 * var(--unit)); position: absolute; left: calc(var(--full) / -2); top: calc(var(--full) / -2); width: var(--full); height: var(--full); transform: translate(calc(var(--x) * var(--unit)), calc(var(--y) * var(--unit))) rotate(calc(var(--turn) * 1deg)) scale(calc(var(--size) / 20 * var(--squash)), calc(var(--size) / 20)); }
.landing .snap { padding: calc(0.7 * var(--unit)); background: var(--print-white); box-shadow: var(--shadow-1); cursor: pointer; }
.landing .snap > span { display: block; width: 100%; height: 100%; overflow: hidden; }
.landing :is(.snap, .loose) img { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.landing [data-close-up="1"] img { transform: scale(1.9); transform-origin: 18% 30%; }
.landing [data-close-up="2"] img { transform: scale(1.9); transform-origin: 82% 72%; }
.landing .snap.open { z-index: 3; box-shadow: var(--shadow-2); cursor: zoom-out; }
.landing .snap.open img { transform: none; }
.landing .snap.carried { z-index: 4; box-shadow: var(--shadow-2); }
.landing .table #add { z-index: 1; display: grid; place-items: center; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: var(--gold); box-shadow: var(--shadow-add); color: var(--on-gold); }
.landing .table #add[hidden] { display: none; }
.landing .table #add::before { content: ""; position: absolute; inset: -30%; }
.landing .table #add svg { width: calc(11 * var(--unit)); height: calc(11 * var(--unit)); stroke-width: 2.6; rotate: var(--level, 0deg); animation: hero-ask 1.6s var(--ease) 3; }
.landing .table #add:focus-visible { outline: 6px solid var(--fg); outline-offset: 4px; }
@keyframes hero-ask { 50% { transform: scale(1.3); } }
.landing .table-link { position: absolute; inset: 0; z-index: 2; }
.landing .table-link:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
.landing .tour-pause { position: absolute; right: 0; top: 0; z-index: 2; display: grid; place-items: center; width: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; background: none; color: var(--muted); }
.landing .tour-pause[hidden] { display: none; }
.landing .tour-pause svg { width: 18px; height: 18px; }
.landing .table-foot { display: grid; gap: 0 var(--space-md); max-width: var(--wide); margin: var(--space-sm) auto 0; }
.landing .table-count { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; margin: 0; color: var(--muted); }
.landing .table-name { margin-right: 4px; color: var(--fg); font-weight: 600; overflow-wrap: anywhere; }
.landing .table-count > span { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.landing .table-count .live-dot { margin: 0 4px 0 0; }
.landing #counter { min-width: 0; color: var(--fg); font: 500 15px/1.5 var(--mono); font-variant-numeric: tabular-nums; }
.landing .table-says { min-height: 1.5em; margin: 0; color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }
.landing .hand { display: flex; align-items: center; gap: 10px; margin-top: var(--space-sm); }
.landing :is(.hand, .table-says)[hidden] { display: none; }
.landing .loose { flex: none; width: 56px; height: 56px; min-height: 0; margin: 0; padding: 3px; border: 0; border-radius: 0; background: var(--print-white); box-shadow: var(--shadow-1); cursor: grab; touch-action: none; transform: rotate(-5deg); transition: transform var(--dur-base) var(--ease), opacity var(--dur-fast) ease-out; }
.landing .loose:nth-child(2) { transform: rotate(3deg); }
.landing .loose:nth-child(3) { transform: rotate(-2deg); }
@media (hover: hover) { .landing .loose:hover { transform: translateY(-4px); } }
.landing .loose:is(:disabled, .lifted) { opacity: 0; }
.landing .loose:focus-visible { outline: 2px solid var(--fg); outline-offset: 3px; }
.landing .own-photo { min-width: 0; margin-left: 4px; }
.landing .own { min-height: 44px; margin: -10px 0; padding: 0; border: 0; background: none; box-shadow: none; color: var(--fg); font: 600 15px/1.2 var(--font); text-align: left; text-decoration: underline; text-decoration-color: var(--faint); text-underline-offset: 4px; }
.landing .own:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .own-note { margin: 0; color: var(--muted); font: 400 13px/1.4 var(--font); }
.landing .device { width: fit-content; padding: 10px; border-radius: 44px; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), var(--shadow-2); color: var(--fg); }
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
.landing .device :is(#grid, .photos) { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.landing .device :is(#grid, .photos) figure { position: relative; aspect-ratio: 1; overflow: hidden; background: var(--line); content-visibility: visible; }
.landing .device :is(#grid, .photos) img { display: block; width: 100%; height: 100%; object-fit: cover; }
#hero-news { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .hero-tabs label::after, .landing :is(.loose, .sketches g) { transition: none; }
  .landing .table #add svg { animation: none; }
}
@media (forced-colors: active) {
  .hero-tabs label:has(:checked)::after { background: Highlight; }
  .landing .table #add { border: 8px solid Highlight; }
}
@media (min-width: 600px) { .landing .hero .ctas { flex-direction: row; } }
@media (min-width: 900px) {
  .landing .hero { grid-template-columns: var(--pad) max-content minmax(0, 1fr) calc((100% - 2 * var(--pad)) * 7 / 12) var(--pad); grid-template-rows: 70fr auto auto auto 30fr; }
  .landing .band { display: flex; flex-direction: column; grid-area: 1 / 1 / 2 / -1; }
  .landing .hero-text { width: calc((100% - 24px) * 5 / 12); margin-top: auto; }
  .landing .hero-create { grid-area: 2 / 2; padding: var(--space-xl) 0 0; }
  .landing .hero-price { grid-area: 3 / 2 / 4 / 4; padding: var(--space-md) 24px 0 0; }
  .landing .hero-try { grid-area: 4 / 2 / 5 / 4; padding: var(--space-md) 0 0; }
  .landing .hero-play { --wide: clamp(24rem, (var(--tall) - 280px) * 1.1, 46rem); grid-area: 1 / 4 / 6 / 5; align-self: center; margin: calc(60px + var(--space-sm)) 0 0 24px; padding: 0; }
  .hero-kinds, .hero-tabs { flex-wrap: wrap; gap: 0 22px; }
  .hero-kinds { margin: 0; padding: 0; overflow: visible; -webkit-mask-image: none; mask-image: none; }
  .landing .hero-typed { margin-right: 0; }
  .landing .table-foot { grid-template-columns: minmax(0, 1fr) auto; }
  .landing .hand { grid-area: 1 / 2 / 3 / 3; margin-top: 0; }
  .scan { display: flex; grid-area: 5 / 2 / 6 / 4; align-self: start; align-items: center; gap: var(--space-md); width: fit-content; margin-top: var(--space-xl); color: var(--muted); font: 400 13px/1.5 var(--font); text-decoration: none; }
  .scan:hover { color: var(--fg); }
  .scan:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
  .scan-qr { flex: none; width: 5rem; line-height: 0; background: #fff; padding: 6px; border-radius: var(--radius-control); box-shadow: var(--shadow-1); }
  .scan-qr :is(svg, img) { display: block; width: 100%; height: auto; }
}
@media (min-width: 1200px) {
  .landing .hero-try { grid-area: 2 / 3; padding: var(--space-xl) 0 0 var(--space-sm); }
}`;
