export const EVENT_PAGE_CSS = `
#digest { display: block; margin: 16px 0; padding: 12px 16px; }
#digest label { margin: 0 0 4px; }
#digest .row { display: flex; gap: 8px; align-items: center; }
#digest input { flex: 1; min-width: 0; max-width: none; margin: 0; }
#digest button { flex: none; width: auto; margin: 0; }
#digest p { margin: 4px 0 0; }
figure > button.like, figure > button.star { display: none; }
button.like { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 400; }
button.like svg { width: 16px; height: 16px; }
button.like[aria-pressed="true"] { color: var(--fg); }
button.like[aria-pressed="true"] svg { fill: currentColor; animation: like-pop 200ms ease-out; }
@keyframes like-pop { 50% { transform: scale(1.35); } }
@media (prefers-reduced-motion: reduce) { button.like[aria-pressed="true"] svg { animation: none; } }
button.star { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); }
button.star svg { width: 16px; height: 16px; }
button.star[aria-pressed="true"] { color: var(--fg); }
button.star[aria-pressed="true"] svg { fill: currentColor; }
#viewer .pill.star { color: var(--print-white); }
#highlight-note { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); margin: 0; padding: 8px 16px; border-radius: var(--radius-pill); background: var(--print-white); color: var(--ink); font-size: 14px; text-align: center; opacity: 0; pointer-events: none; transition: opacity 0.15s; z-index: 5; }
#highlight-note.show { opacity: 1; }
#viewer .pill[aria-pressed="true"] svg { fill: currentColor; }
#likers { margin: 0; padding: 0; list-style: none; font-size: 1rem; }
#likers li { padding: var(--space-sm) 0; }
#like-full .n { padding: 12px 4px; margin: -12px -4px; }
#viewer .pill.like { width: auto; min-width: 44px; padding: 0 12px; gap: var(--space-xs); color: var(--print-white); font-size: 14px; font-variant-numeric: tabular-nums; }
#comments-panel { position: fixed; inset: auto 0 0 0; z-index: 5; display: none; flex-direction: column; max-height: 70vh; max-height: 70dvh; padding: var(--space-md) 0 env(safe-area-inset-bottom); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised); box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.5); }
#comments-panel.open { display: flex; animation: sheet-up 220ms ease-out; touch-action: none; }
#comments-panel.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { #comments-panel.springing { transition: none; } }
#comments-panel #comments { touch-action: pan-y; }
#comments-scrim { position: fixed; inset: 0; z-index: 4; background: rgba(0, 0, 0, 0.6); }
#comments-scrim[hidden] { display: none; }
#comments-panel .panel-head { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--space-md) var(--space-sm); }
#comments-panel h2 { margin: 0; font-size: 1.0625rem; font-weight: 600; }
#comments-panel .panel-head button { width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
#comments { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-md); font-size: 14px; overflow-wrap: anywhere; }
#comments-btn-count { margin-left: 4px; font-size: 14px; font-variant-numeric: tabular-nums; }
#viewer #comments-btn { width: auto; min-width: 44px; padding: 0 12px; }
@media (min-width: 900px) {
  #viewer > div.col { flex-direction: row; }
}
@media (min-width: 900px) {
  #comments-panel, #comments-panel.open { position: static; display: flex; flex: none; width: 22rem; max-height: none; border-radius: 0; box-shadow: none; animation: none; border-left: 1px solid var(--line); padding-top: calc(12px + env(safe-area-inset-top)); }
  #comments-scrim { display: none; }
  #comments-panel .panel-head button, #comments-btn { display: none !important; }
}
#comments .comment { display: grid; grid-template-columns: 32px 1fr auto; column-gap: var(--space-sm); align-items: start; padding: var(--space-sm) 0; }
#comments .avatar { grid-row: 1 / span 2; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: var(--body-raised); border: 1px solid var(--line-dark); color: var(--muted-dark); font-size: 0.8125rem; font-weight: 700; }
#comments p { grid-column: 2; grid-row: 1 / span 2; margin: 0; font-size: 1rem; line-height: 1.5; }
#comments .by { display: block; font-size: 1.0625rem; font-weight: 600; line-height: 1.3; }
#comments time { grid-column: 3; grid-row: 1; color: var(--muted-dark); font-size: 0.8125rem; line-height: 1.6; }
#comments button { grid-column: 2 / span 2; justify-self: start; width: auto; min-height: 44px; margin: 4px 0 0; padding: 0 10px; font-size: 12px; background: transparent; color: var(--muted-dark); border-color: var(--muted-dark); }
#viewer .who-box { flex: 1; min-width: 0; display: flex; flex-direction: column; }
#viewer #when { color: var(--muted-dark); font-size: 0.8125rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer #position { display: none; color: var(--muted-dark); font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
#viewer .pill .label { display: none; font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
#viewer .pill .n { order: 1; }
@media (min-width: 900px) {
  #viewer #position { display: block; }
  #viewer .pill:has(.label) { width: auto; padding: 0 16px; gap: var(--space-sm); }
  #viewer .pill .label { display: inline; order: 2; }
}
#comment-form { display: flex; gap: 8px; padding: var(--space-sm) var(--space-md); }
#comment-form input { flex: 1; min-width: 0; min-height: 44px; margin: 0; background: var(--body-raised); color: var(--print-white); border: 1px solid var(--muted-dark); }
#comment-form input::placeholder { color: var(--muted-dark); }
#comment-form #comment-chars { flex: none; align-self: center; font-size: 13px; color: var(--muted-dark); }
#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
#viewer a.pill { text-decoration: none; }
#viewer #delete { color: var(--void-red); border-color: var(--void-red); }
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; margin: 0 auto; max-width: var(--column); z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: normal; white-space: nowrap; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
#selectbar[hidden] { display: none; }
#selectbar span { flex-basis: 100%; text-align: center; font-weight: 700; font-size: 14px; }
#selectbar button { width: auto; min-height: 44px; margin: 0; padding: 8px 16px; }
#selectbar button.icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; }
#selectbar button.icon svg { width: 22px; height: 22px; }
#selectbar button.busy::after { content: ""; display: inline-block; width: 14px; height: 14px; margin-left: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { #selectbar button.busy::after { animation-duration: 2s; } }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
#viewer { max-width: 100vw; max-height: 100vh; max-height: 100dvh; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; color: var(--print-white); }
#viewer .col { position: relative; display: flex; flex-direction: column; height: 100%; }
#viewer .step { display: flex; align-items: center; justify-content: center; position: absolute; top: 50%; z-index: 1; width: 48px; height: 48px; margin: -24px 0 0; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: var(--counter-black); color: var(--print-white); transition: opacity 180ms ease-out; }
#viewer .step[hidden], #viewer.bar-away .step { display: none; }
@media (pointer: coarse) {
  #viewer .step { width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); border: 0; opacity: 0; }
}
#prev { left: 4px; }
#next { right: 4px; }
#viewer-bar { position: absolute; left: 0; right: 0; bottom: 0; background: var(--counter-black); transition: opacity 180ms ease-out; }
#viewer-bar.away { opacity: 0; visibility: hidden; transition: opacity 180ms ease-out, visibility 0s 180ms; }
@media (min-width: 900px) {
  #viewer-bar { right: 22rem; }
  #viewer #next { right: calc(22rem + 4px); }
}
@media (prefers-reduced-motion: reduce) { #viewer-bar { transition: none; } }
#viewer .round { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: 12px; z-index: 1; width: 44px; height: 44px; padding: 0; margin: 0; border-radius: 50%; border: 0; background: rgba(0, 0, 0, 0.6); color: var(--print-white); display: flex; align-items: center; justify-content: center; }
#viewer .info { overflow-wrap: normal; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); }
#viewer #who { flex: 1; font-weight: 700; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer .actions { flex: none; display: flex; gap: 4px; align-items: center; }
@media (max-width: 899px) {
  #viewer .info { flex-wrap: wrap; }
  #viewer .who-box { flex-basis: 100%; }
  #viewer .actions { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-end; }
}
#viewer .pill { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--print-white); }
#viewer .pill.busy { opacity: 0.5; cursor: progress; }
#viewer .pill:active { background: var(--line); }
#viewer { background: color-mix(in srgb, var(--counter-black) calc(var(--fade, 1) * 100%), transparent); }
#viewer::backdrop { background: transparent; }
#flyer { position: fixed; margin: 0; padding: 0; max-width: none; object-fit: cover; transform-origin: center; pointer-events: none; }
#viewer.flying #slide-full { opacity: 0; }
@media (min-width: 600px) and (max-width: 899px) {
  #comments-panel { inset: 0; margin: auto; height: fit-content; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding-bottom: var(--space-md); border-radius: var(--radius-sheet); animation: none; }
}
`;
