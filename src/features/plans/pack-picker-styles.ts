import { PACK_COUNTS } from "./packs";
import { PAID_TIERS } from "./tiers";

const pickedCount = PACK_COUNTS.map((events) => `.picker:has(input[name="events"][value="${events}"]:checked) .count.of-${events}`).join(", ");
const pickedSize = PAID_TIERS.map(({ plan }) => `.picker:has(input[name="tier"][value="${plan}"]:checked) .quote.of-${plan}`).join(", ");

// Choosing one size, and the price of the size chosen.
export const SIZE_PICKER_CSS = `
.picker fieldset { min-width: 0; margin: var(--space-lg) 0 0; padding: 0; border: 0; }
.picker legend, .count-slider label { margin: 0; padding: 0; color: var(--fg); font: 600 15px/1.4 var(--font); }
.picker .choices { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-sm); }
.picker .choices label { position: relative; flex: 1 1 0; display: flex; align-items: center; justify-content: center; min-height: 52px; margin: 0; padding: 0 2px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); color: var(--fg); font: 300 28px/1 var(--font-display); white-space: nowrap; cursor: pointer; }
.picker .choices input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.picker .choices label:has(:checked) { border-color: transparent; background: var(--fg); color: var(--bg); }
.picker .choices label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; }
.picker .count, .picker .quote { display: none; }
${pickedSize} { display: block; }
`;

export const PACK_PICKER_CSS = `${SIZE_PICKER_CSS}.picker .counts .choices { gap: 6px; }
.count-slider { display: none; grid-template-columns: 1fr auto; align-items: center; gap: var(--space-xs) var(--space-md); margin: var(--space-lg) 0 0; }
@media (max-width: 379px) { .count-slider label, .stepper { grid-column: 1 / -1; } .stepper { justify-content: space-between; } }
.picker.scripted .count-slider { display: grid; }
.picker.scripted .counts { display: none; }
@media (scripting: enabled) { .count-slider { display: grid; } .picker .counts { display: none; } }
.stepper { display: flex; align-items: center; gap: var(--space-xs); }
.stepper button { width: 44px; height: 44px; margin: 0; padding: 0; border: 1px solid var(--hairline-strong); border-radius: 50%; background: transparent; color: var(--fg); font: 400 24px/1 var(--font); touch-action: manipulation; }
.stepper button[aria-disabled="true"] { opacity: 0.38; cursor: default; }
.stepper output { min-width: 64px; color: var(--fg); font: 300 44px/1 var(--font-display); text-align: center; }
.count-slider input[type="range"] { grid-column: 1 / -1; appearance: none; -webkit-appearance: none; width: 100%; max-width: none; height: 44px; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: linear-gradient(var(--fg) 0 0) 0 50% / var(--done, 18%) 4px no-repeat, linear-gradient(var(--hairline-strong) 0 0) 0 50% / 100% 4px no-repeat; box-shadow: none; cursor: pointer; touch-action: pan-y; }
.count-slider input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; border: 3px solid var(--raised); border-radius: 50%; background: var(--fg); box-shadow: var(--shadow-key); }
.count-slider input[type="range"]::-moz-range-thumb { width: 22px; height: 22px; border: 3px solid var(--raised); border-radius: 50%; background: var(--fg); box-shadow: var(--shadow-key); }
.count-slider input[type="range"]:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: 6px; }
.ladder { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.ladder button { flex: 1 1 0; display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start; min-height: 44px; margin: 0; padding: var(--space-sm) 0; border: 0; border-top: 2px solid var(--hairline-strong); border-radius: 0; background: transparent; color: var(--muted); font: 400 13px/1.4 var(--font); text-align: left; }
.ladder b { font: 600 15px/1.3 var(--font); white-space: nowrap; }
@media (max-width: 359px) { .ladder b { font-size: 13px; } }
.ladder button[aria-pressed="true"] { border-top-color: var(--fg); color: var(--fg); }
.ladder button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
${pickedCount} { display: contents; }
.picker .quotes { min-height: 92px; margin: var(--space-lg) 0 var(--space-md); }
.picker .quote { margin: 0; }
.picker .quote b { display: block; margin: 0 0 var(--space-xs); color: var(--fg); font: 500 40px/1.1 var(--mono); font-variant-numeric: tabular-nums; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.picker .settled-quote { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
@media (prefers-reduced-motion: no-preference) { .picker .quote b { animation: quote-lands var(--dur-fast) var(--ease); } }
@keyframes quote-lands { from { transform: translateY(6px); } }
`;
