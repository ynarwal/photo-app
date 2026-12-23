// The words on one side and something to play with on the other, on the landing page and the organisers page.
export const OFFER_CSS = `
.landing .offer-show { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); align-items: center; gap: clamp(32px, 6vw, 96px); overflow-x: clip; }
.landing .offer-show.flip { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
.landing .offer-show.flip .offer-words { order: 2; }
.landing .offer-words > p { max-width: 26em; margin: 20px 0 0; color: var(--muted); font: 400 19px/1.5 var(--font); text-wrap: pretty; }
.landing a.offer-act { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 52px; margin-top: 28px; padding: 0 28px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); text-decoration: none; }
@media (hover: hover) { .landing a.offer-act:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); } }
.landing a.offer-act:active { transform: scale(0.98); }
.landing a.offer-act:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
@media (max-width: 899px) {
  .landing :is(.offer-show, .offer-show.flip) { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .landing .offer-show.flip .offer-words { order: 0; }
  .landing .offer-words > p { margin-top: 14px; font-size: 17px; }
  .landing a.offer-act { width: 100%; }
}
`;
