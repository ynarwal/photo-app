export const DOOR_CSS = `
.landing .door-view { position: relative; grid-column: 1 / -1; width: 100%; max-width: 40rem; margin-bottom: 20px; border-radius: var(--radius-control); overflow: hidden; }
.landing .door-scene { display: block; width: 100%; height: auto; }
.landing :is(.door-left, .door-right) { transform-box: fill-box; transform: scaleX(0.12); }
.landing .door-left { transform-origin: 0 50%; }
.landing .door-right { transform-origin: 100% 50%; }
.landing .bubble { position: absolute; top: 22%; display: flex; align-items: center; gap: 6px; padding: 6px 7px; border-radius: var(--radius-control); background: var(--print-white); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3); color: #1b1b1b; font: 600 11px/1 var(--font); white-space: nowrap; }
.landing .bubble svg { width: 15px; height: 15px; }
.landing .bubble.of-guest { left: 3%; }
.landing .bubble.of-stranger { right: 3%; }
@media (min-width: 480px) {
  .landing .bubble { top: 34%; padding: 8px 10px; font-size: 13px; }
  .landing .bubble::after { content: ""; position: absolute; top: 100%; width: 12px; height: 8px; background: var(--print-white); clip-path: polygon(0 0, 100% 0, 50% 100%); }
  .landing .bubble.of-guest::after { right: 20px; }
  .landing .bubble.of-stranger::after { left: 55%; }
}
@media (min-width: 900px) {
  .landing .access .tray { grid-template-rows: 1fr auto auto auto 1fr; }
  .landing .door-view { grid-area: 2 / 1; max-width: none; margin-bottom: 28px; }
  .landing .access .ways { grid-area: 3 / 1; }
  .landing .access .rule { grid-area: 4 / 1; margin-top: var(--space-md); }
}
`;
