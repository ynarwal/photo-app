export const BIG_SCREEN_CSS = `
.landing .screen-show h2 { font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display); letter-spacing: normal; }
.landing .screen-show .paid-mark { margin: 0 0 var(--space-md); border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); }
.landing .screen-show .stage { margin-inline: calc(-1 * var(--pad)); border-radius: 0; background: var(--photo-ground); box-shadow: none; color: #e8e8e8; }
.landing .screen-show .stage { display: block; place-items: normal; margin-top: 48px; padding: 0; }
.landing .venue { position: relative; display: grid; }
.landing .slide-frame { container-type: inline-size; --vh: 0.5625cqw; position: relative; display: block; aspect-ratio: 16 / 9; background: var(--photo-ground); color: #e8e8e8; overflow: hidden; text-decoration: none; }
.landing .slide-frame:focus-visible { outline: 2px solid #e8e8e8; outline-offset: -4px; }
.landing .slides img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: contain; background: center / contain no-repeat; }
.landing .slides .arriving { animation: slide-arrive 0.8s ease both, slide-zoom 6s linear forwards; }
@keyframes slide-arrive { from { opacity: 0; } }
@keyframes slide-zoom { to { transform: scale(1.06); } }
@media (prefers-reduced-motion: reduce) { .landing .slides .arriving { animation: slide-arrive var(--dur-fast) ease-out both; } }
.landing .slide-foot { position: absolute; left: calc(4.4 * var(--vh)); bottom: calc(4.4 * var(--vh)); display: grid; justify-items: start; gap: calc(1.2 * var(--vh)); max-width: 62%; }
.landing .slide-credit { padding: max(3px, 0.9 * var(--vh)) max(8px, 1.8 * var(--vh)); border-radius: var(--radius-pill); background: rgba(58, 58, 58, 0.92); font: 600 max(11px, 2.04 * var(--vh))/1.3 var(--font); }
.landing .slide-corner { display: flex; align-items: center; gap: max(8px, 2.2 * var(--vh)); max-width: 100%; padding: max(6px, 2.2 * var(--vh)); border-top: 3px solid var(--wrapper-cobalt); border-radius: 8px; background: #1f1f1f; color: #e8e8e8; font: 600 13px/1.25 var(--font); }
.landing .slide-corner > :last-child { min-width: 0; }
.landing .slide-title { display: flex; align-items: baseline; gap: max(6px, 1.2 * var(--vh)); }
.landing .slide-title b { overflow: hidden; font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
.landing .slide-count { flex: none; color: #b4b4b4; font: 500 max(11px, 2.1 * var(--vh))/1 var(--mono); font-variant-numeric: tabular-nums; }
.landing .slide-hint { display: none; margin: 0; font-size: 2.5cqw; }
.landing .slide-qr { flex: none; box-sizing: border-box; width: max(40px, 15 * var(--vh)); padding: max(2px, 1 * var(--vh)); line-height: 0; background: #fff; border-radius: var(--radius-button); overflow: hidden; }
.landing .slide-qr svg { width: 100%; height: auto; shape-rendering: crispEdges; }
@container (min-width: 600px) { .landing .slide-hint { display: block; margin-top: calc(1 * var(--vh)); font-size: max(13px, 2.5 * var(--vh)); } .landing .slide-title b { font-size: calc(4.2 * var(--vh)); } }
@container (min-width: 860px) { .landing .slide-title b { font: 300 max(28px, 5.9 * var(--vh))/1.04 var(--font-display); } }
.landing .sender { position: relative; z-index: 1; justify-self: center; width: 264px; margin-top: 12px; }
.landing .sender-name { margin: 12px 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .sender-phone { padding: 10px 10px 0; border-radius: 44px 44px 0 0; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.16), var(--shadow-2); }
.landing .sender-screen { padding: 20px 14px 16px; border-radius: 34px 34px 0 0; background: var(--bg); color: var(--fg); }
.landing .sender-title { margin: 0 0 12px; font: 600 17px/1.25 var(--font); text-wrap: balance; }
.landing .sender[inert] .sender-title { visibility: hidden; }
.landing .sender-photos { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; }
.landing .sender-photos button { position: relative; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: var(--line); aspect-ratio: 1; }
.landing .sender-photos img { display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .sender-photos [aria-current="true"] { outline: 3px solid var(--live); outline-offset: -3px; }
.landing .sender-photos button:focus-visible { z-index: 1; outline: 3px solid var(--fg); outline-offset: 2px; }
.landing .screen-news { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (min-width: 720px) {
  .landing .screen-show .stage { padding: 64px var(--pad) 0; }
  .landing .venue { grid-template-columns: minmax(0, 1fr) auto; align-items: end; }
  .landing .slide-frame { margin-bottom: 64px; border-radius: 8px; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14); }
  .landing .sender { width: 248px; margin: 0 0 0 -56px; }
}
@media (min-width: 900px) {
  .landing .screen-show .split > h2 { grid-column: 1 / span 8; }
  .landing .screen-show .split > p { grid-column: 1 / -1; grid-row: 2; max-width: 60ch; margin-top: var(--space-md); }
  .landing .screen-show .stage { grid-row: 3; }
}
`;
