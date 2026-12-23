export const BIG_SCREEN_CSS = `
.landing .screen-show .stage { margin: 48px calc(-1 * var(--pad)) 0; background: var(--photo-ground); color: #e8e8e8; }
.landing .screen-show .stage { position: relative; padding-top: 20px; overflow: hidden; overflow: clip; }
.landing .glow { position: absolute; inset: -20% -10% -10%; opacity: 0.5; filter: blur(60px) saturate(1.3); }
.landing .glow img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.landing .glow .arriving { animation: slide-arrive var(--dur-develop) var(--ease); }
.landing .stage::after { content: ""; position: absolute; inset: 0; background: radial-gradient(ellipse at 45% 45%, transparent 30%, rgba(0, 0, 0, 0.82) 88%); }
.landing .venue { position: relative; z-index: 1; display: grid; }
.landing .venue :is(.slide-frame, .crowd) { grid-area: 1 / 1; }
.landing .venue .crowd { position: relative; z-index: 1; align-self: end; margin-bottom: -46px; fill: #000; }
.landing .venue .crowd .arms { stroke: #000; }
.landing .slide-frame { container-type: inline-size; --vh: 0.5625cqw; position: relative; display: block; aspect-ratio: 16 / 9; background: var(--photo-ground); color: #e8e8e8; border-radius: 6px; box-shadow: 0 0 0 6px #0f0f0f, 0 0 0 7px rgba(255, 255, 255, 0.18), 0 0 90px rgba(255, 255, 255, 0.12); overflow: hidden; text-decoration: none; }
.landing .slide-frame:focus-visible { outline: 2px solid #e8e8e8; outline-offset: -4px; }
.landing .slides img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: contain; background: center / contain no-repeat; }
.landing .slides .arriving { animation: slide-arrive var(--dur-develop) ease both, slide-zoom 6s linear forwards; }
@keyframes slide-arrive { from { opacity: 0; } }
@keyframes slide-zoom { to { transform: scale(1.06); } }
@media (prefers-reduced-motion: reduce) { .landing .slides .arriving { animation: slide-arrive var(--dur-fast) ease-out both; } }
.landing .slide-foot { position: absolute; left: calc(4.4 * var(--vh)); bottom: calc(4.4 * var(--vh)); display: grid; justify-items: start; gap: calc(1.2 * var(--vh)); max-width: 62%; }
.landing .slide-credit { padding: max(3px, 0.9 * var(--vh)) max(8px, 1.8 * var(--vh)); border-radius: var(--radius-pill); background: rgba(58, 58, 58, 0.92); font: 600 max(11px, 2.04 * var(--vh))/1.3 var(--font); }
.landing .slide-corner { display: flex; align-items: center; gap: max(8px, 2.2 * var(--vh)); max-width: 100%; padding: max(6px, 2.2 * var(--vh)); border-radius: 8px; background: #1f1f1f; color: #e8e8e8; font: 600 13px/1.25 var(--font); }
.landing .slide-corner > :last-child { min-width: 0; }
.landing .slide-title { display: flex; align-items: baseline; gap: max(6px, 1.2 * var(--vh)); }
.landing .slide-title b { overflow: hidden; font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
.landing .slide-count { flex: none; color: #b4b4b4; font: 500 max(11px, 2.1 * var(--vh))/1 var(--mono); font-variant-numeric: tabular-nums; }
.landing .slide-hint { display: none; margin: 0; font-size: 2.5cqw; }
.landing .slide-qr { flex: none; box-sizing: border-box; width: max(40px, 15 * var(--vh)); padding: max(2px, 1 * var(--vh)); line-height: 0; background: #fff; border-radius: var(--radius-button); overflow: hidden; }
.landing .slide-qr :is(svg, img) { width: 100%; height: auto; shape-rendering: crispEdges; }
@container (min-width: 600px) { .landing .slide-hint { display: block; margin-top: calc(1 * var(--vh)); font-size: max(13px, 2.5 * var(--vh)); } .landing .slide-title b { font-size: calc(4.2 * var(--vh)); } }
@container (min-width: 860px) { .landing .slide-title b { font: 300 max(28px, 5.9 * var(--vh))/1.04 var(--font-display); } }
.landing .sender { position: relative; z-index: 2; justify-self: center; width: 264px; margin-top: 64px; }
.landing .sender-phone { padding: 10px 10px 0; border-radius: 44px 44px 0 0; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.16), var(--shadow-2); }
.landing .sender-screen { padding: 20px 14px 16px; border-radius: 34px 34px 0 0; background: var(--bg); color: var(--fg); }
.landing .sender-title { margin: 0 0 12px; font: 600 17px/1.25 var(--font); text-wrap: balance; }
.landing .sender[inert] .sender-title { visibility: hidden; }
.landing .sender-photos { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; }
.landing .sender-photos:has(:nth-child(5):not([hidden])) { grid-template-columns: repeat(3, 1fr); }
.landing .sender-photos [hidden] { display: none; }
.landing .sender-photos button { position: relative; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: var(--line); aspect-ratio: 1; }
.landing .sender-photos img { display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .sender-photos [aria-current="true"] { outline: 3px solid var(--live); outline-offset: -3px; }
.landing .sender-photos button:focus-visible { z-index: 1; outline: 3px solid var(--fg); outline-offset: 2px; }
@media (min-width: 720px) {
  .landing .screen-show .stage { padding: 72px var(--pad) 0; }
  .landing .venue { grid-template-columns: minmax(0, 1fr) 220px; align-items: end; }
  .landing .slide-frame { margin-bottom: 110px; }
  .landing .venue .crowd { height: 170px; margin-bottom: 0; }
  .landing .slide-foot { bottom: calc(18 * var(--vh)); }
  .landing .sender { grid-area: 1 / 2; width: 256px; margin: 0 0 0 -36px; }
  .landing .sender-photos:has(:nth-child(5):not([hidden])) { grid-template-columns: repeat(2, 1fr); }
}
`;
