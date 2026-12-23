import { LANDING_HERO_CSS } from "./landing-hero-styles";
import { BIG_SCREEN_CSS } from "./landing-big-screen-styles";
import { PHOTO_CHECK_CSS } from "./landing-photo-check-styles";
import { TABLE_TENT_CSS } from "./landing-table-tent-styles";

export const LANDING_CSS = `
body.landing { --pad: max(80px, calc((100vw - 1280px) / 2)); --section-gap: clamp(72px, 8vw, 120px); --house-curve: cubic-bezier(0.165, 0.84, 0.44, 1); max-width: none; padding: 0; }
@media (max-width: 1199px) { body.landing { --pad: 48px; } }
@media (max-width: 719px) { body.landing { --pad: 20px; } }
.landing .brand { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); height: 60px; }
.landing .brand nav { display: flex; gap: var(--space-sm); }
.landing .brand a:not(.wordmark) { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: var(--radius-control); color: var(--muted); font: 550 15px/1 var(--font); letter-spacing: -0.011em; text-decoration: none; white-space: nowrap; transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease); }
.landing .brand a:last-child { margin-right: -14px; }
@media (max-width: 359px) {
  .landing .brand a:not(.wordmark) { padding: 0 var(--space-xs); font-size: 14px; }
  .landing .brand a:last-child { margin-right: calc(-1 * var(--space-xs)); }
}
@media (hover: hover) { .landing .brand a:not(.wordmark):hover { background: var(--surface-2); color: var(--fg); } }
.landing .brand a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
${LANDING_HERO_CSS}
.landing ::selection { background: color-mix(in srgb, var(--gold) 30%, transparent); }
.landing .ctas { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
a.cta { display: inline-flex; justify-content: center; align-items: center; text-decoration: none; }
.landing main > * { margin-block: var(--section-gap); }
.landing main section { padding-inline: var(--pad); }
.landing main h2 { max-width: 13em; margin: 0; color: var(--fg); font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; text-wrap: balance; }
.landing .pricing-page h1 { max-width: 13em; margin: 0; color: var(--fg); font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; text-wrap: balance; }
.landing .lede { max-width: 60ch; margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font); text-wrap: pretty; }
.landing section.fade { opacity: 0; }
.landing section.fade :is(h2, .stage, .tray, .questions) { opacity: 0; transform: translateY(16px); }
.landing section.fade.shown { opacity: 1; transition: opacity var(--dur-slow) var(--ease); }
.landing section.fade.shown :is(h2, .stage, .tray, .questions) { opacity: 1; transform: none; transition: opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease); }
.landing section.fade.shown :is(.stage, .tray, .questions) { transition-delay: 70ms; }
@media (prefers-reduced-motion: reduce) { .landing section.fade :is(h2, .stage, .tray, .questions) { transform: none; } }
.landing .steps { counter-reset: step; display: grid; gap: var(--space-lg); padding: var(--space-lg) var(--space-md); list-style: none; }
.landing .steps li { counter-increment: step; display: grid; grid-template-columns: 7rem 1fr; grid-template-rows: auto 1fr; align-items: start; column-gap: 20px; }
.landing .steps li::before { content: counter(step); grid-area: 1 / 2; padding-top: var(--space-sm); color: var(--faint); font: 500 15px/1.2 var(--mono); }
.landing .steps .mini { grid-area: 1 / 1 / 3 / 2; }
.landing .step-text { grid-area: 2 / 2; max-width: 17em; margin: var(--space-sm) 0 0; color: var(--fg); font: 600 17px/1.35 var(--font); text-wrap: balance; }
.mini { position: relative; display: flex; flex-direction: column; justify-content: flex-end; width: 100%; margin: 0; aspect-ratio: 9 / 16; border: 5px solid #1f1f1f; border-radius: 20px; background: var(--bg); box-shadow: var(--shadow-2); overflow: hidden; color: var(--fg); font: 400 12px/1.2 var(--font); }
.mini-band { position: absolute; inset: 0 0 auto; z-index: 1; padding: 7px var(--space-sm) var(--space-sm); background: var(--material); color: var(--fg); font: 600 12px/1.2 var(--font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini-grid { position: absolute; top: 2.25rem; left: 0; right: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.mini-grid img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.mini-dim { position: absolute; inset: 0; z-index: 1; background: var(--scrim); }
.mini-sheet { position: relative; z-index: 2; display: grid; gap: var(--space-sm); padding: var(--space-md) var(--space-sm) var(--space-sm); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--raised); color: var(--fg); box-shadow: var(--shadow-sheet); }
.mini-share { flex: 1; display: grid; align-content: center; gap: var(--space-md); margin-top: 2.25rem; padding: 0 12px; }
.mini-qr { padding: 6px; border-radius: var(--radius-control); background: #fff; box-shadow: inset 0 0 0 1px var(--hairline); line-height: 0; }
.mini-qr :is(svg, img) { display: block; width: 100%; height: auto; shape-rendering: crispEdges; }
.mini-btn { padding: var(--space-sm); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font-weight: 600; text-align: center; }
.mini-option { padding: var(--space-sm); border-top: 1px solid var(--hairline); }
.mini-option:first-child { border-top: 0; }
.mini-shutter { position: relative; z-index: 2; flex: none; align-self: center; width: 2.5rem; height: 2.5rem; margin: var(--space-sm); border-radius: 50%; background: var(--gold); box-shadow: var(--shadow-add); }
.mini-shutter::before, .mini-shutter::after { content: ""; position: absolute; left: 50%; top: 50%; width: 40%; height: 2px; border-radius: 1px; background: var(--on-gold); transform: translate(-50%, -50%); }
.mini-shutter::after { transform: translate(-50%, -50%) rotate(90deg); }
.landing .twins { display: grid; gap: var(--section-gap) 24px; }
.landing .entries { display: grid; align-content: center; gap: var(--space-md); margin-inline: 0; margin-bottom: 0; padding: var(--space-lg) var(--space-md); }
.landing .entry { width: fit-content; max-width: min(26rem, 88%); margin: 0; padding: 20px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.landing .entry p { margin: 0; color: var(--fg); font: 400 22px/1.32 var(--font); text-wrap: balance; }
.landing .entry footer { display: flex; gap: var(--space-md); margin-top: 10px; color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .entry.voice { justify-self: end; }
.landing .entry .wave { display: block; width: 13.5rem; max-width: 100%; color: var(--fg); }
.landing .voice-time { margin-left: auto; font: 500 13px/1.5 var(--mono); font-variant-numeric: tabular-nums; }
.landing .originals .tray { padding: var(--space-md); }
.landing .viewer { display: flex; flex-direction: column; height: 100%; margin: 0; overflow: hidden; border-radius: var(--radius-button); background: var(--photo-ground); color: #e8e8e8; box-shadow: var(--shadow-1); }
.landing .viewer img { display: block; flex: 1; width: 100%; min-height: 0; aspect-ratio: 4 / 3; object-fit: contain; }
.landing .viewer-bar { display: flex; align-items: center; justify-content: space-between; min-height: 52px; padding: 0 var(--space-md); font: 600 15px/1.2 var(--font); }
.landing .viewer-bar b { font-weight: 600; }
.landing .viewer-bar svg { width: 20px; height: 20px; }
.landing .price-list { margin: 0; padding: 0; list-style: none; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.landing .price-list li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 56px; padding: 16px 20px; color: var(--fg); font: 400 15px/1.2 var(--font); }
.landing .price-list li + li { border-top: 1px solid var(--hairline); }
.landing .price-list .price { color: var(--fg); font: 500 15px/1.2 var(--mono); font-variant-numeric: tabular-nums; }
.landing .price-pack { margin-top: var(--space-lg); padding: 0 20px; }
.landing .price-pack + .price-pack { margin-top: var(--space-sm); }
.landing .price-pack :is(h2, h3) { max-width: none; margin: 0 0 var(--space-xs); color: var(--fg); font: 600 17px/1.3 var(--font); text-wrap: balance; }
.landing .price-pack p { max-width: 40rem; margin: 0; color: var(--muted); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
.landing :is(.price-pack a, .price-all) { display: inline-flex; align-items: center; min-height: 44px; color: var(--fg); font: 600 15px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.landing :is(.price-pack a, .price-all):hover { text-decoration-color: currentColor; }
.landing :is(.price-pack a, .price-all):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing a.price-all { margin: 0 20px; color: var(--muted); }
.landing main > .pricing-page { margin-top: var(--space-lg); }
.landing .pricing-page .price-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "title price" "photos price"; align-content: center; column-gap: var(--space-md); row-gap: 2px; min-height: 64px; padding-block: 12px; }
.landing .pricing-page .price-list .title { grid-area: title; }
.landing .pricing-page .price-list .price { grid-area: price; align-self: center; }
.landing .pricing-page .price-list .photos { grid-area: photos; color: var(--muted); font: 400 14px/1.3 var(--font); font-variant-numeric: tabular-nums; }
.landing .price-compare { width: 100%; border-collapse: collapse; color: var(--fg); font: 400 15px/1.4 var(--font); }
.landing .price-compare :is(th, td) { padding: 12px 8px; border-top: 1px solid var(--hairline); text-align: center; vertical-align: top; white-space: nowrap; }
.landing .price-compare thead th { border-top: 0; font-weight: 600; }
.landing .price-compare :is(th, td):first-child { padding-left: 0; font-weight: 400; text-align: left; white-space: normal; overflow-wrap: normal; text-wrap: pretty; }
.landing .price-compare .no { color: var(--muted); }
.landing .price-column { max-width: 40rem; margin-top: 48px; }
.landing .price-pack p + p { margin-top: var(--space-sm); }
.landing .price-column .price-pack { margin-top: var(--space-lg); }
.landing .questions { margin-top: 40px; }
.landing .faq details + details { border-top: 1px solid var(--hairline); }
.landing .faq summary { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 56px; padding: var(--space-sm) 0; color: var(--fg); font: 600 17px/1.3 var(--font); cursor: pointer; list-style: none; }
.landing summary::-webkit-details-marker { display: none; }
.landing .faq summary::after { content: ""; flex: none; width: 8px; height: 8px; margin-right: 4px; border-right: 2px solid var(--faint); border-bottom: 2px solid var(--faint); transform: rotate(45deg); transition: transform var(--dur-base) var(--ease); }
.landing details[open] > summary::after { transform: rotate(-135deg); }
.landing .faq summary:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .faq p { max-width: 40rem; margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
.landing .closing { background: var(--bg); color: var(--fg); }
.landing main .closing h2 { max-width: none; margin: 0 0 32px; color: var(--fg); font: 200 clamp(44px, 5vw, 72px)/1 var(--font-display); }
.landing :is(.closing, .sticky-bar) a.cta { min-height: 52px; padding: 0 22px; border: 1px solid var(--accent); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); }
.landing :is(.closing, .sticky-bar) a.cta.ghost { border-color: var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); }
.landing :is(.closing, .sticky-bar) a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.landing :is(.closing, .sticky-bar) a.cta.ghost:hover { background: color-mix(in srgb, var(--fg) 6%, var(--raised)); border-color: var(--hairline); }
.landing :is(.closing, .sticky-bar) a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
@media (max-width: 599px) { .landing .closing .ctas { flex-direction: column; } }
:is(body.landing, body.info) > footer { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-lg); padding: 48px var(--pad) calc(48px + env(safe-area-inset-bottom)); border-top: 1px solid var(--hairline); background: var(--surface-2); }
:is(body.landing, body.info) > footer .wordmark { flex-basis: 100%; }
:is(body.landing, body.info) > footer a:not(.wordmark) { display: inline-flex; align-items: center; min-height: 44px; color: var(--muted); font: 600 15px/1 var(--font); text-decoration: none; }
@media (hover: hover) { :is(body.landing, body.info) > footer a:not(.wordmark):hover { color: var(--fg); } }
:is(body.landing, body.info) > footer a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: var(--radius-button); }
:is(body.landing, body.info) > footer small { flex-basis: 100%; color: var(--faint); font: 400 13px/1.5 var(--font); }
.sticky-bar { display: none; }
@media (max-width: 37.4375rem) {
  .sticky-bar:not([hidden]) { position: fixed; left: 0; right: 0; bottom: 0; z-index: 4; display: flex; gap: var(--space-sm); padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline); }
  .landing .sticky-bar a.cta { flex: 1; padding: 0 var(--space-sm); white-space: nowrap; }
}
@media (min-width: 600px) {
  .landing .steps { grid-template-columns: repeat(3, 1fr); padding: 40px var(--space-lg); }
  .landing .steps li { grid-template-columns: minmax(0, 12.5rem); grid-template-rows: auto auto 1fr; justify-content: center; }
  .landing .steps .mini { grid-area: 1 / 1; }
  .landing .steps li::before { grid-area: 2 / 1; padding-top: var(--space-lg); }
  .landing .step-text { grid-area: 3 / 1; }
}
@media (min-width: 900px) {
  .landing .steps { padding: 56px 64px; }
  .landing .twins { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); grid-template-rows: auto auto 1fr; row-gap: 0; padding-inline: var(--pad); }
  .landing .twins section { display: grid; grid-template-rows: subgrid; grid-row: span 3; padding: 0; }
  .landing .entries { padding: 48px; }
  .landing .originals .tray { padding: var(--space-lg); }
  .landing .faq { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 24px; align-items: start; }
  .landing .faq h2 { position: sticky; top: 48px; }
  .landing .questions { margin-top: 0; }
}
${BIG_SCREEN_CSS}
${PHOTO_CHECK_CSS}
${TABLE_TENT_CSS}
`;
