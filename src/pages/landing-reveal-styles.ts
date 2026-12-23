export const REVEAL_CSS = `
.landing .reveal .tray { display: grid; justify-items: center; gap: 8px; padding: 46px 12px 16px; }
.landing .evening { position: relative; isolation: isolate; overflow: hidden; }
.landing .sky { position: absolute; inset: 0; z-index: -1; display: block; }
.landing .pile { position: relative; width: 100%; max-width: 30rem; height: 76px; --gap: 24px; }
.landing .photo-back { position: absolute; left: calc(50% - 29px); top: 0; width: 58px; line-height: 0; box-shadow: 0 6px 14px rgba(0, 0, 0, 0.3); opacity: 0; --x: calc((var(--i) - (var(--prints) - 1) / 2) * var(--gap)); transform: translate(var(--x), -60px); transition: opacity 200ms, transform 420ms var(--ease); }
.landing .photo-back svg { width: 100%; }
.landing .photo-back.in { opacity: 1; transform: translate(var(--x), var(--drop, 4px)) rotate(var(--turn, -9deg)); }
.landing .photo-back:nth-child(4n + 2) { --drop: -3px; --turn: 6deg; }
.landing .photo-back:nth-child(4n + 3) { --drop: 6px; --turn: -3deg; }
.landing .photo-back:nth-child(4n) { --drop: 0px; --turn: 10deg; }
.landing .pile p { position: absolute; left: 0; right: 0; bottom: 0; width: max-content; max-width: 100%; box-sizing: border-box; margin: 0 auto; padding: 5px 12px; border-radius: var(--radius-pill); background: var(--raised); color: var(--fg); font: 600 14px/1.4 var(--font); }
.landing .guest-phone { --zoom: 0.72; margin: 0; }
@media (min-width: 390px) { .landing .guest-phone { --zoom: 0.74; } }
.landing .guest-phone figcaption { width: max-content; margin: 0 0 6px; padding: 3px 10px; border-radius: var(--radius-pill); background: var(--raised); color: var(--fg); font: 400 13px/1.5 var(--font); }
.landing .guest-phone .frame { width: 300px; height: 380px; }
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
  .landing .photo-back:not(.in) { transform: translate(var(--x), var(--drop, 4px)) rotate(var(--turn, -9deg)); }
  .landing .photo-back { transition: opacity 200ms; }
  .landing .guest-phone [data-added-at] { transform: none; }
}
.landing .clock { box-sizing: border-box; width: 100%; max-width: 30rem; margin: 0; padding: 12px 16px; border-radius: var(--radius-control); background: var(--raised); color: var(--fg); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.28); }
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
  .landing .reveal .tray { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); grid-template-rows: 1fr auto auto 1fr; align-items: center; gap: 28px 48px; min-height: 680px; box-sizing: border-box; padding: 72px 64px; }
  .landing .reveal .clock { grid-area: 2 / 2; padding: 28px 32px 32px; }
  .landing .pile { grid-area: 3 / 2; max-width: none; height: 172px; --gap: 34px; }
  .landing .photo-back { left: calc(50% - 46px); top: 14px; width: 92px; }
  .landing .guest-phone { --zoom: 0.96; grid-area: 1 / 1 / 5 / 2; }
  .landing .guest-phone .frame { height: 540px; }
  .landing .clock { max-width: none; }
  .landing .clock-time { font-size: 76px; }
  .landing .clock-label { margin-top: var(--space-lg); }
}
`;
