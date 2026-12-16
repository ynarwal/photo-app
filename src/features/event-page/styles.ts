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
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; margin: 0 auto; max-width: var(--column); z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: normal; white-space: nowrap; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
#selectbar[hidden] { display: none; }
#selectbar span { flex-basis: 100%; text-align: center; font-weight: 700; font-size: 14px; }
#selectbar button { width: auto; min-height: 44px; margin: 0; padding: 8px 16px; }
#selectbar button.icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; }
#selectbar button.icon svg { width: 22px; height: 22px; }
#selectbar button.busy::after { content: ""; display: inline-block; width: 14px; height: 14px; margin-left: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { #selectbar button.busy::after { animation-duration: 2s; } }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
`;
