export const LANDING_CSS = `
body.landing { --pad: max(var(--space-md), calc((100% - 60rem) / 2 + var(--space-md))); --house-curve: cubic-bezier(0.165, 0.84, 0.44, 1); --lift: 0 8px 24px rgba(0, 0, 0, 0.35); --block-raised: var(--body-raised); max-width: none; padding: 0; }
@media (prefers-color-scheme: light) { body.landing { --lift: 0 8px 24px rgba(89, 102, 132, 0.12); --block-raised: color-mix(in srgb, var(--line-light) 40%, var(--print-white)); } }
.landing .stage.cobalt { --lift: 0 8px 24px rgba(0, 0, 0, 0.35); }
body.landing > footer, .landing main > :is(.chat, .pricing, .faq) { margin-inline: var(--pad); }
.landing .hero { --pad: 80px; }
@media (max-width: 1199px) { .landing .hero { --pad: 48px; } }
@media (max-width: 719px) { .landing .hero { --pad: 20px; } }
.landing .band { padding: env(safe-area-inset-top) var(--pad) 48px; background: var(--bg); color: var(--fg); border-bottom: 0; }
.landing .brand { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); height: 60px; }
.landing .brand a { display: inline-flex; align-items: center; min-height: 44px; margin-right: -14px; padding: 0 14px; border-radius: var(--radius-control); color: var(--muted); font: 550 15px/1 var(--font); letter-spacing: -0.011em; text-decoration: none; transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease); }
@media (hover: hover) { .landing .brand a:hover { background: var(--surface-2); color: var(--fg); } }
.landing .brand a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .band h1 { margin: var(--space-lg) 0 var(--space-md); color: var(--fg); font: 600 clamp(40px, 11vw, 46px)/0.95 var(--font); letter-spacing: -0.056em; text-transform: none; white-space: pre-line; text-wrap: balance; overflow-wrap: normal; word-break: normal; hyphens: none; }
@media (min-width: 900px) { .landing .band h1 { font-size: clamp(42px, 5.83vw, 84px); line-height: 0.92; } }
.landing .band .ctas { flex-direction: column; }
@media (min-width: 600px) { .landing .band .ctas { flex-direction: row; } }
.landing .band .ctas a.cta { min-height: 52px; padding: 0 24px; border: 1px solid var(--accent); border-radius: 14px; background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); letter-spacing: -0.011em; }
.landing .band .ctas a.cta.ghost { border-color: var(--hairline); background: var(--surface-2); color: var(--fg); }
.landing .band .ctas a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.landing .band .ctas a.cta.ghost:hover { background: color-mix(in srgb, var(--fg) 10%, var(--surface-2)); border-color: var(--hairline); }
.landing .band .ctas a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing ::selection { background: color-mix(in srgb, var(--safelight) 30%, transparent); }
.landing .lead { margin: 0 0 var(--space-lg); max-width: 34rem; color: var(--muted); font: 400 17px/1.45 var(--font); text-wrap: pretty; }
@media (min-width: 900px) { .landing .lead { font-size: 18px; } }
.landing .ctas { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
a.cta { display: inline-flex; justify-content: center; align-items: center; min-height: 48px; padding: 0 24px; border: 1px solid var(--wrapper-cobalt); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); font-weight: 700; text-decoration: none; transition: background 0.15s; }
a.cta:hover { background: var(--wrapper-cobalt-deep); border-color: var(--wrapper-cobalt-deep); }
.landing a.cta.ghost { background: transparent; color: var(--link); }
.landing a.cta.ghost:hover { background: color-mix(in srgb, var(--wrapper-cobalt) 18%, transparent); }
.landing .hero { position: relative; }
.landing .hero-phone { display: flex; flex-direction: column; align-items: center; gap: var(--space-md); padding: var(--space-xl) var(--pad) 0; }
.phone { display: block; width: calc(15rem + 4px); border: 10px solid #161617; border-radius: 44px; background: #161617; color: inherit; text-decoration: none; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), var(--shadow-3); transition: transform 220ms var(--house-curve); }
.phone:hover { transform: translateY(-4px); }
.phone:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
.screen { position: relative; border-radius: 34px; overflow: hidden; background: var(--bg); }
.phone .frame { position: relative; width: 22.5rem; height: 36rem; overflow: hidden; zoom: 0.6222; pointer-events: none; }
.phone #top { position: relative; }
.phone #bar { position: absolute; }
.phone #grid figure img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.hero-tabs { display: flex; justify-content: center; gap: var(--space-xs); }
.hero-tabs[hidden] { display: none; }
.hero-tabs button { min-height: 44px; padding: 0 14px; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--muted); font: 550 14px/1.2 var(--font); letter-spacing: normal; text-transform: none; }
.hero-tabs button:hover { color: var(--fg); }
.hero-tabs button[aria-pressed="true"] { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline), var(--shadow-1); color: var(--safelight-ink); }
.hero-tabs button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.scan { display: none; }
@media (min-width: 900px) {
  .landing .band { display: flex; flex-direction: column; min-height: 46rem; }
  .landing .hero-text { margin-block: auto; max-width: calc(100% - 18rem - 64px); }
  .landing .hero-phone { position: absolute; top: calc(env(safe-area-inset-top) + 60px + var(--space-lg)); right: var(--pad); padding: 0; }
  .scan { display: flex; align-items: center; gap: var(--space-md); max-width: 18rem; color: var(--muted); font: 550 14px/1.4 var(--font); text-decoration: none; }
  .scan:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
  .scan-qr { flex: none; width: 6rem; line-height: 0; background: #fff; padding: 6px; border-radius: 12px; }
  .scan-qr svg { width: 100%; height: auto; }
}
.landing main h2 { margin: 0 0 var(--space-md); font-size: 2.5rem; font-weight: 500; line-height: 1.1; letter-spacing: -0.02em; white-space: pre-line; text-wrap: balance; }
.landing main > :is(.tiles, .chat, .pricing, .faq, .closing) { margin-top: 56px; }
.landing section.fade { opacity: 0; transform: translateY(16px); }
.landing section.fade.shown { opacity: 1; transform: none; transition: opacity 400ms var(--house-curve), transform 400ms var(--house-curve); }
.landing .split { display: grid; grid-template-columns: var(--pad) 1fr var(--pad); grid-template-areas: ". title ." ". text ." "stage stage stage"; }
.landing .split > h2 { grid-area: title; margin: 0; padding-top: 56px; }
.landing .split > p { grid-area: text; max-width: 28rem; margin: var(--space-md) 0 0; padding-bottom: 40px; font-size: 1.125rem; }
.landing .stage { grid-area: stage; display: grid; place-items: center; padding: 48px var(--space-lg); overflow: clip; background: var(--wrapper-cobalt); color: var(--print-white); }
.landing .stage.raised { background: var(--block-raised); color: var(--fg); }
.landing .steps { display: grid; margin: 0; padding: 0; list-style: none; }
.landing .steps li { grid-area: 1 / 1; width: 9rem; }
.landing .steps li:nth-child(1) { transform: translateX(-45%) rotate(-6deg); }
.landing .steps li:nth-child(2) { transform: translateX(45%) rotate(6deg); }
.landing .steps .mini, .landing .mini.single { box-shadow: var(--lift); }
.landing .mini.single { width: 12.5rem; }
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
.mini-notes { position: absolute; top: 2.25rem; left: 0; right: 0; display: grid; gap: var(--space-sm); padding: var(--space-sm); }
.mini-notes p { display: flex; align-items: center; gap: var(--space-sm); margin: 0; padding: var(--space-sm); background: var(--bg); color: var(--fg); border-radius: 8px; font-weight: 600; }
.mini-voice { width: 4rem; height: 0.5rem; border-radius: var(--radius-pill); background: var(--wrapper-cobalt); }
.mini-lock { position: absolute; inset: 0; display: grid; place-items: center; padding: var(--space-md); text-align: center; text-transform: uppercase; letter-spacing: 0.06em; }
.mini-viewer { background: var(--counter-black); }
.mini-viewer img { flex: 1; min-height: 0; width: 100%; object-fit: contain; }
.mini-viewer-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); padding: var(--space-sm); font: 700 0.75rem/1.2 system-ui, sans-serif; }
.mini-viewer-bar b { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mini-viewer-bar .mini-pill { flex: none; white-space: nowrap; }
.mini-notes b { flex: none; white-space: nowrap; }
.mini-pill { display: inline-flex; align-items: center; gap: var(--space-xs); padding: 6px 10px; border: 1px solid var(--line-dark); border-radius: var(--radius-pill); font-size: 0.625rem; letter-spacing: 0.06em; text-transform: uppercase; }
.mini-pill svg { width: 12px; height: 12px; }
.landing .slide-frame { position: relative; display: block; width: 100%; max-width: 32rem; aspect-ratio: 16 / 9; border: 6px solid var(--line); border-radius: 8px; background: var(--body-black); overflow: hidden; box-shadow: var(--lift); }
.landing .slide-frame img { display: block; width: 100%; height: 100%; object-fit: contain; }
.landing .slide-corner { position: absolute; left: var(--space-sm); bottom: var(--space-sm); display: flex; align-items: center; gap: var(--space-sm); max-width: 70%; padding: var(--space-xs) var(--space-sm); background: var(--body-black); color: var(--print-white); border-left: 4px solid var(--wrapper-cobalt); font: 800 0.625rem/1.1 var(--font-wrapper); text-transform: uppercase; }
.landing .slide-qr { flex: none; width: 3rem; line-height: 0; background: #fff; padding: 3px; }
.landing .slide-qr svg { width: 100%; height: auto; }
.landing .tent-stack { display: grid; width: 100%; max-width: 24rem; }
.landing .tent-stack > * { grid-area: 1 / 1; }
.landing .qr-card { justify-self: end; align-self: start; display: grid; justify-items: center; gap: var(--space-xs); width: 7.5rem; margin-right: var(--space-lg); padding: var(--space-sm); background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: var(--lift); transform: rotate(6deg); font: 800 0.625rem/1.1 var(--font-wrapper); text-align: center; text-transform: uppercase; }
.landing .qr-card-code { width: 100%; line-height: 0; }
.landing .qr-card-code svg { width: 100%; height: auto; }
.landing .tent { position: relative; container-type: inline-size; display: flex; align-items: center; gap: 4cqw; align-self: end; margin-top: 4.5rem; padding: var(--space-md); background: #fff; color: #000; border: 1px solid #000; border-radius: 4px; box-shadow: var(--lift); }
.landing .tent-qr { flex: none; width: 34%; line-height: 0; }
.landing .tent-qr svg { width: 100%; height: auto; }
.landing .tent-text { flex: 1; min-width: 0; }
.landing .tent h3 { margin: 0; color: var(--wrapper-cobalt); font: 800 1.125rem/1.1 var(--font-wrapper); text-wrap: balance; }
.landing .tent p { margin: var(--space-xs) 0 0; font-size: 0.75rem; }
.landing .tent .tent-how { font-weight: 700; }
.landing .tent .tent-url { font: 700 0.625rem/1.3 var(--font-counter); overflow-wrap: anywhere; }
.landing .tent .tent-url span { display: block; font: 400 0.625rem/1.3 system-ui, sans-serif; }
.landing .tiles > h2 { margin-inline: var(--pad); }
.landing .tile-grid { display: grid; margin-top: var(--space-xl); }
@media (min-width: 600px) { .landing .tile { min-height: 13rem; } }
.landing .tile { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-sm); padding: var(--space-lg); background: var(--bg); color: var(--fg); text-decoration: none; }
.landing .tile h3 { margin: 0; font-size: 1.375rem; font-weight: 500; line-height: 1.15; white-space: pre-line; }
.landing .tile p { margin: 0; }
.landing .tile.link { padding-bottom: 88px; }
.landing .tile.link:focus-visible { outline: 2px solid var(--fg); outline-offset: -4px; }
.landing .tile-arrow { position: absolute; right: var(--space-lg); bottom: var(--space-lg); display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--wrapper-cobalt); color: var(--print-white); }
.landing .tile-arrow svg { width: 20px; height: 20px; transition: transform 220ms var(--house-curve); }
.landing .tile.link:is(:hover, :focus-visible) .tile-arrow svg { transform: translateX(4px); }
@media (max-width: 599px) { .landing .tile:nth-child(even) { background: var(--block-raised); } }
@media (min-width: 600px) and (max-width: 899px) {
  .landing .tile-grid { grid-template-columns: repeat(2, 1fr); }
  .landing .tile:is(:nth-child(4n+2), :nth-child(4n+3)) { background: var(--block-raised); }
}
@media (min-width: 900px) {
  .landing .tile-grid { grid-template-columns: repeat(4, 1fr); }
  .landing .tile:is(:nth-child(8n+2), :nth-child(8n+4), :nth-child(8n+5), :nth-child(8n+7)) { background: var(--block-raised); }
}
.landing .chat-points { display: grid; gap: var(--space-lg); margin: 0; padding: 0; list-style: none; }
.landing .chat-points li { padding-top: var(--space-md); border-top: 1px solid var(--line); }
.landing .pricing > p { max-width: 28rem; margin: 0; font-size: 1.125rem; }
.landing .price-list { max-width: 40rem; margin: var(--space-lg) 0 var(--space-md); padding: 0; list-style: none; }
.landing .price-list li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 56px; border-top: 1px solid var(--line); font-weight: 600; }
.landing .price-list li:last-child { border-bottom: 1px solid var(--line); }
.landing .price-list .price { font-variant-numeric: tabular-nums; }
.landing .pricing > .price-features { margin-bottom: var(--space-md); }
.landing .pricing > .price-note { font-size: 1rem; }
.landing .paid-mark { display: block; margin-bottom: var(--space-xs); font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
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
@media (prefers-reduced-motion: reduce) { .phone, a.cta, .landing .tile-arrow svg { transition: none; } .phone:hover, .landing .tile.link:is(:hover, :focus-visible) .tile-arrow svg { transform: none; } }
@media (min-width: 48rem) {
  .phone { width: calc(18rem + 4px); }
  .phone .frame { zoom: 0.7556; }
  .landing main > :is(.tiles, .chat, .pricing, .faq, .closing) { margin-top: 88px; }
  .landing .closing { padding-block: 64px; }
  .landing .closing h2 { font-size: 2.25rem; }
}
@media (min-width: 900px) {
  .landing main h2 { font-size: 3.25rem; }
  .landing .split { min-height: 30rem; grid-template-columns: var(--pad) 1fr 1fr var(--pad); grid-template-rows: 1fr 1fr; grid-template-areas: ". title stage stage" ". text stage stage"; }
  .landing .split.flip { grid-template-areas: "stage stage title ." "stage stage text ."; }
  .landing .split > h2 { align-self: end; padding: 0 var(--space-xl) 0 0; }
  .landing .split > p { align-self: start; padding: 0 var(--space-xl) 0 0; }
  .landing .split.flip > :is(h2, p) { padding: 0 0 0 var(--space-xl); }
  .landing .stage { padding: 56px 48px; }
  .landing .steps li { width: 11rem; }
  .landing .mini.single { width: 13rem; }
  .landing .chat-points { grid-template-columns: repeat(3, 1fr); gap: var(--space-xl); }
}
`;
