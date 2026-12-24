const SIZES = [1, 2, 3, 4, 5, 6];

// Without the script, the checked size shows its price by itself.
const CHECKED_SIZE = SIZES.map((place) => `.price-sizes:has(.size:nth-child(${place}) :checked) .read:nth-child(${place}) { visibility: visible; }`).join("\n");

const CHOSEN_CARD = ".price-sizes :is(.size[data-near], .size-row:not(:has([data-near])) .size:has(:checked)) .size-card";

const SIZES_CSS = `
.landing main > .price-sizes { container-type: inline-size; display: grid; grid-template: "say sheet" auto "answer sheet" 1fr "sizes sizes" auto / minmax(0, 5fr) minmax(0, 7fr); gap: 32px 64px; margin-top: 40px; }
.landing main > .price-sizes:has(.photo-sheet[hidden]) { grid-template: "say" auto "answer" auto "sizes" auto / minmax(0, 1fr); }
.price-sizes .say { grid-area: say; }
.price-sizes h1 { margin: 0; color: var(--fg); font: 200 clamp(48px, 5.2vw, 76px)/1 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; }
.landing .price-sizes .lede { max-width: 34ch; margin-top: 20px; }
.price-sizes .photo-sheet { grid-area: sheet; position: relative; min-height: 340px; border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess); overflow: hidden; }
.photo-sheet canvas { position: absolute; inset: 0; width: 100%; height: 100%; color: var(--line); touch-action: pan-y pinch-zoom; cursor: grab; }
.photo-sheet canvas:active { cursor: grabbing; }
.price-sizes .answer { grid-area: answer; align-self: end; container-type: inline-size; }
.price-sizes .readout { display: grid; grid-template-columns: minmax(0, 1fr); overflow-x: clip; }
.price-sizes .read { grid-area: 1 / 1; visibility: hidden; }
${CHECKED_SIZE}
.price-sizes .size-price { display: flex; align-items: baseline; gap: 14px; margin: 0; color: var(--fg); font: 500 min(clamp(56px, 5.4vw, 80px), 17cqi)/1 var(--mono); letter-spacing: -0.04em; font-variant-numeric: tabular-nums; white-space: nowrap; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.price-sizes .size-price span { color: var(--muted); font: 400 22px/1 var(--font); letter-spacing: 0; }
.price-sizes .size-facts { margin: 12px 0 0; color: var(--muted); font: 400 clamp(14px, 4.4cqi, 17px)/1.5 var(--font); text-wrap: pretty; }
@media (min-width: 600px) and (max-width: 899px), (min-width: 1280px) { .price-sizes .size-facts span { display: block; } }
.price-sizes .settled-size { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
.price-sizes .start { display: flex; align-items: center; gap: 10px 20px; flex-wrap: wrap; margin-top: 20px; }
.price-sizes .start a.cta { min-height: 52px; padding: 0 24px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); }
.price-sizes .start a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.price-sizes .start p { margin: 0; color: var(--muted); font: 400 15px/1.4 var(--font); }
.price-sizes .start p span { display: inline-block; }
.price-sizes .sizes { grid-area: sizes; min-width: 0; margin: 0; padding: 0; border: 0; }
.price-sizes legend { margin-bottom: 12px; padding: 0; color: var(--fg); font: 600 15px/1.3 var(--font); }
.price-sizes .size-row { display: grid; grid-template-columns: repeat(${SIZES.length}, minmax(0, 1fr)); gap: 12px; }
.price-sizes .size { --shrink: 0.03; position: relative; display: flex; min-height: 116px; margin: 0; color: var(--fg); cursor: pointer; }
.price-sizes .size:has(:checked) { --away: 0; }
.price-sizes .size input { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.price-sizes .size-card { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: var(--space-xs); padding: 16px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); transform: scale(calc(1 - var(--shrink) * var(--away, 1))); transform-origin: calc(100% * var(--place) / var(--last)) 50%; transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease); }
.price-sizes .size:active .size-card { background: color-mix(in srgb, var(--fg) 10%, transparent); }
.price-sizes .who { color: var(--muted); font: 400 15px/1 var(--font); }
.price-sizes .who b { margin-right: 2px; color: var(--fg); font: 300 44px/0.9 var(--font-display); }
.price-sizes .cost { font: 500 17px/1.2 var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
@media (hover: hover) { .price-sizes .size:hover .size-card { background: var(--surface-2); } }
${CHOSEN_CARD} { border-color: transparent; background: var(--fg); color: var(--bg); box-shadow: var(--shadow-1); }
${CHOSEN_CARD} :is(.who, .who b) { color: var(--bg); }
.price-sizes .size:has(:focus-visible) .size-card { outline: 2px solid var(--fg); outline-offset: 2px; }
@media (forced-colors: active) { ${CHOSEN_CARD} { border: 3px solid Highlight; } }
@media (min-width: 900px) and (max-width: 1099px) { .price-sizes .size-row { gap: 8px; } .price-sizes .size-card { padding: 10px; } }
@media (max-width: 899px) {
  .landing main > .price-sizes { display: flex; flex-direction: column; align-items: stretch; gap: 0; margin-top: 12px; }
  .price-sizes h1 { font-size: clamp(42px, 12vw, 64px); }
  .landing .price-sizes .lede { margin-top: 10px; font-size: 17px; }
  .price-sizes .photo-sheet { flex: none; min-height: 0; aspect-ratio: 9 / 4; margin-top: 20px; }
  .price-sizes .sizes { order: 2; margin-top: 18px; }
  .price-sizes .answer { order: 3; align-self: stretch; margin-top: 18px; }
  .price-sizes .size-row { --card: clamp(136px, 34vw, 240px); display: flex; gap: 10px; margin: 0 calc(-1 * var(--pad)); padding: 6px var(--pad); overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
  .price-sizes .size-row::-webkit-scrollbar { display: none; }
  .price-sizes .size { --shrink: 0.06; flex: none; width: var(--card); min-width: min-content; min-height: 100px; scroll-snap-align: start; scroll-margin-left: calc(var(--pad) + var(--place) * (100cqi - var(--card)) / var(--last)); }
  .price-sizes .size-card { padding: 14px; }
  .price-sizes legend { font-size: clamp(14px, 4.4cqi, 15px); }
  .price-sizes .size-facts { margin-top: 8px; font-size: clamp(14px, 4.4cqi, 15px); }
  .price-sizes .start { margin-top: 16px; }
  .price-sizes .start a.cta { width: 100%; }
}
@media (max-width: 899px) and (max-height: 480px) { .price-sizes .photo-sheet { aspect-ratio: auto; height: 50vh; height: 50svh; } }
`;

const INCLUDES_CSS = `
.price-includes .panels { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 24px; margin-top: 48px; }
.price-includes .panels > div { padding: 32px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.price-includes .panels > .paid-events { --fg: #e8e8e8; --muted: var(--muted-dark); --hairline: rgba(255, 255, 255, 0.12); background: var(--body-black); }
@media (prefers-color-scheme: dark) { .price-includes .panels > .paid-events { background: var(--surface-2); } }
.price-includes h3 { max-width: none; margin: 0 0 20px; color: var(--fg); font: 300 34px/1.04 var(--font-display); }
.price-includes ul { margin: 0; padding: 0; list-style: none; }
.price-includes li { padding: 15px 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 17px/1.4 var(--font); text-wrap: pretty; }
.price-includes li:last-child { padding-bottom: 0; }
.paid-events li { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 4px 16px; }
.paid-events b { font-weight: 600; }
.paid-events span { color: var(--muted); }
.price-includes .notes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px 48px; margin-top: 56px; }
.price-includes .notes p { margin: 0; color: var(--muted); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
.price-includes .notes b { display: block; color: var(--fg); font-weight: 600; }
.landing main > .price-offers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.price-offers .offer { display: flex; flex-direction: column; align-items: flex-start; padding: 28px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.landing .price-offers h2 { max-width: none; font: 300 34px/1.04 var(--font-display); }
.price-offers p { margin: 12px 0 0; color: var(--muted); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
.price-offers .offer-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; color: var(--fg); font: 500 40px/1 var(--mono); letter-spacing: -0.03em; }
.price-offers .offer-price span { color: var(--muted); font: 400 17px/1 var(--font); letter-spacing: 0; }
.price-offers a { margin-top: auto; padding-top: 8px; }
@media (max-width: 899px) {
  .price-offers .offer-price { font-size: 30px; }
  .price-includes .panels, .price-includes .notes, .landing main > .price-offers { grid-template-columns: minmax(0, 1fr); }
  .paid-events li { grid-template-columns: minmax(0, 1fr); }
  .price-includes .panels { margin-top: 32px; }
  .price-includes .panels > div { padding: 24px 20px; }
}
`;

export const PRICING_CSS = SIZES_CSS + INCLUDES_CSS;
