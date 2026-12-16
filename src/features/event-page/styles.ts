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
#comment-form { display: flex; gap: 8px; padding: var(--space-sm) var(--space-md); }
#comment-form input { flex: 1; min-width: 0; min-height: 44px; margin: 0; background: var(--body-raised); color: var(--print-white); border: 1px solid var(--muted-dark); }
#comment-form input::placeholder { color: var(--muted-dark); }
#comment-form #comment-chars { flex: none; align-self: center; font-size: 13px; color: var(--muted-dark); }
#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; margin: 0 auto; max-width: var(--column); z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: normal; white-space: nowrap; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
#selectbar[hidden] { display: none; }
#selectbar span { flex-basis: 100%; text-align: center; font-weight: 700; font-size: 14px; }
#selectbar button { width: auto; min-height: 44px; margin: 0; padding: 8px 16px; }
#selectbar button.icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; }
#selectbar button.icon svg { width: 22px; height: 22px; }
#selectbar button.busy::after { content: ""; display: inline-block; width: 14px; height: 14px; margin-left: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { #selectbar button.busy::after { animation-duration: 2s; } }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
@media (min-width: 600px) and (max-width: 899px) {
  #comments-panel { inset: 0; margin: auto; height: fit-content; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding-bottom: var(--space-md); border-radius: var(--radius-sheet); animation: none; }
}
`;
