// Pictures of places and things: the sign on a table, the backgrounds, the crowd in front of a screen and a photo in flight.
export const LANDING_SCENE_CSS = `
.landing-flyer { position: fixed; left: 0; top: 0; z-index: 50; transform-origin: 0 0; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35); pointer-events: none; }
.landing-flyer > * { display: block; width: 100%; height: 100%; object-fit: cover; }
.landing-flyer.held { outline: 4px solid var(--danger-text); }
.landing .scene { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 100%; }
.landing .sign { position: absolute; left: 50%; bottom: 84px; box-sizing: border-box; width: 190px; padding: 22px 16px 16px; border-radius: var(--radius-button); background: var(--print-white); box-shadow: 0 22px 26px -12px rgba(60, 30, 15, 0.5); color: #1b1b1b; text-align: center; transform: translateX(-50%); }
.landing .sign b { display: block; font: 300 28px/1.04 var(--font-display); overflow-wrap: anywhere; text-wrap: balance; }
.landing .sign-code { width: 112px; margin: 14px auto 12px; line-height: 0; }
.landing .sign-code :is(svg, img) { width: 100%; height: auto; shape-rendering: crispEdges; }
.landing .sign p { margin: 0; font: 600 13px/1.3 var(--font); }
.landing .crowd { display: block; width: 100%; height: auto; overflow: visible; fill: #0f0f0f; pointer-events: none; }
.landing .crowd .arms { fill: none; stroke: #0f0f0f; stroke-width: 17; stroke-linecap: round; opacity: 0; transform: translateY(40px); transition: transform var(--dur-base) var(--ease), opacity var(--dur-fast) var(--ease); }
.landing .cheer .crowd .arms { opacity: 1; transform: none; }
@media (prefers-reduced-motion: no-preference) { .landing .cheer .crowd .fan { animation: crowd-hop 380ms var(--ease) calc(var(--i) * 34ms) 3; } }
@media (prefers-reduced-motion: reduce) { .landing .crowd .arms { transform: none; } }
@keyframes crowd-hop { 50% { transform: translateY(-13px); } }
`;

export const LANDING_STEPS_CSS = `
.landing .steps { counter-reset: step; display: grid; gap: 40px; margin: 48px 0 0; padding: 0; list-style: none; }
.landing .steps li { min-width: 0; counter-increment: step; }
.landing .pic { position: relative; height: 480px; border-radius: var(--radius-control); overflow: hidden; }
.landing .step-text { display: grid; grid-template-columns: auto 1fr; gap: 12px; max-width: 24em; margin: var(--space-md) 0 0; color: var(--fg); font: 600 18px/1.4 var(--font); text-wrap: pretty; }
.landing .step-text::before { content: counter(step); color: var(--muted); font: 500 18px/1.4 var(--mono); }
.landing .steps-phone { position: absolute; inset: 0; display: grid; place-items: center; }
.landing .steps-phone .device { box-sizing: border-box; width: 212px; height: 418px; padding: 8px; border-radius: 38px; }
.landing .steps-phone .screen { height: 100%; border-radius: 30px; color: var(--fg); }
.landing .steps-phone [data-stage] { position: absolute; inset: 0; box-sizing: border-box; display: none; padding: 22px 14px 14px; outline: none; }
.landing :is([data-at="scan"] [data-stage="scan"], [data-at="name"] [data-stage="name"], [data-at="page"] [data-stage="page"], [data-at="pick"] [data-stage="pick"], [data-at="sent"] [data-stage="sent"]) { display: block; }
.landing [data-stage] > button { width: 100%; min-height: 48px; margin: 0; padding: 0 12px; border: 0; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 16px/1.2 var(--font); }
.landing [data-stage] button[hidden] { display: none; }
.landing [data-stage] button:focus-visible { outline: 3px solid var(--fg); outline-offset: 2px; }
.landing .steps-phone p { margin: 0; }
.landing .steps-phone [data-stage="scan"] { padding: 0; background: #000; }
.landing .seen { position: absolute; inset: 0; overflow: hidden; }
.landing .seen .scene { left: -45%; width: 190%; max-width: none; }
.landing .seen .sign { bottom: 88px; width: 138px; padding: 16px 12px 12px; }
.landing .seen .sign b { font-size: 21px; }
.landing .seen .sign-code { width: 84px; margin: 10px auto 8px; }
.landing .seen .sign p { font-size: 10px; }
.landing .corners { --edge: var(--gold); position: absolute; left: calc(50% - 52px); bottom: 114px; width: 104px; height: 104px; background: linear-gradient(var(--edge) 0 0) 0 0 / 22px 3px, linear-gradient(var(--edge) 0 0) 0 0 / 3px 22px, linear-gradient(var(--edge) 0 0) 100% 0 / 22px 3px, linear-gradient(var(--edge) 0 0) 100% 0 / 3px 22px, linear-gradient(var(--edge) 0 0) 0 100% / 22px 3px, linear-gradient(var(--edge) 0 0) 0 100% / 3px 22px, linear-gradient(var(--edge) 0 0) 100% 100% / 22px 3px, linear-gradient(var(--edge) 0 0) 100% 100% / 3px 22px; background-repeat: no-repeat; }
.landing .how [data-stage="scan"] button { position: absolute; left: 12px; bottom: 14px; width: calc(100% - 24px); border-radius: var(--radius-pill); background: #f8f8f8; color: #1b1b1b; }
.landing .how [data-stage="scan"] button:focus-visible { outline-color: #f8f8f8; }
.landing .evt { display: block; overflow: hidden; font: 600 15px/1.25 var(--font); white-space: nowrap; text-overflow: ellipsis; }
.landing [data-stage="name"] p { margin: 76px 0 12px; font: 600 21px/1.25 var(--font); }
.landing .ask-field { height: 48px; margin-bottom: 12px; padding: 0 14px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); background: var(--raised); font: 400 18px/46px var(--font); }
.landing .typed { position: relative; display: inline-block; overflow: hidden; vertical-align: top; }
.landing .stage-page { padding: 22px 0 14px; }
.landing .how .stage-page { padding-inline: 0; }
.landing .stage-page :is(.evt, .wall-count) { padding-inline: 14px; }
.landing .wall-count { display: flex; align-items: center; gap: 6px; color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .steps-phone .wall-count { margin-top: 4px; }
.landing .wall-count i { width: 7px; height: 7px; border-radius: 50%; background: var(--live); }
.landing .wall-number { color: var(--fg); font: 500 13px/1 var(--mono); }
.landing .cells { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin-top: 12px; }
.landing .cells img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.landing .cells [hidden] { display: none; }
.landing [data-stage="page"] .cells img:nth-child(n + 7) { display: none; }
.landing [data-stage="pick"] p { margin-bottom: 14px; font: 600 18px/1.25 var(--font); }
.landing [data-stage="pick"] .cells { grid-template-columns: repeat(2, 1fr); gap: 4px; margin: 0; }
.landing .cells button { min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: 0; background: none; line-height: 0; }
.landing .cells button:disabled { opacity: 0.35; }
.landing [data-stage] > button.step-add { position: absolute; left: calc(50% - 30px); bottom: 18px; display: grid; place-items: center; width: 60px; height: 60px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: var(--gold); color: var(--on-gold); box-shadow: var(--shadow-add); }
.landing .step-add svg { width: 28px; height: 28px; }
.landing [data-stage="sent"] { text-align: center; }
.landing .tick { display: grid; place-items: center; width: 64px; height: 64px; margin: 86px auto 0; border-radius: 50%; background: var(--live-ink); color: var(--bg); }
.landing .tick svg { width: 32px; height: 32px; }
.landing [data-stage="sent"] p { margin: 16px 0 24px; font: 600 21px/1.25 var(--font); }
.landing .wall .added { animation: step-fade var(--dur-develop) var(--ease); }
.landing .how [data-stage] { animation: step-fade var(--dur-base) var(--ease); }
@media (prefers-reduced-motion: no-preference) {
  .landing .shown .corners { animation: step-focus 2.4s var(--ease) 3; }
  .landing .typed::after { content: ""; position: absolute; inset: 0; background: var(--raised); transform: translateX(100%); animation: step-type 700ms steps(4) 250ms backwards; }
  .landing .step-add::after { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: 50%; background: var(--gold); opacity: 0; animation: step-beckon 1.8s var(--ease) 3; }
}
@keyframes step-fade { from { opacity: 0; } }
@keyframes step-focus { 0%, 100% { transform: scale(1.12); } 40%, 70% { transform: none; } }
@keyframes step-type { from { transform: none; } }
@keyframes step-beckon { from { opacity: 0.6; transform: none; } to { opacity: 0; transform: scale(1.6); } }
@media (min-width: 900px) {
  .landing .steps { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
  .landing .pic { height: clamp(500px, 42vw, 600px); }
  .landing .steps-phone .device { width: 236px; height: 466px; }
  .landing .sign { bottom: 100px; width: 212px; }
  .landing .sign-code { width: 128px; }
  .landing .seen .sign { bottom: 100px; width: 150px; }
  .landing .corners { bottom: 126px; }
}
`;
