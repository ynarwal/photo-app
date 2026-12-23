import { PRESENT_CSS } from "../../pages/present-styles";
import { PAID_TIERS, SIZE_PICKER_CSS } from "../plans";

const guestsOfSize = PAID_TIERS.map(({ plan }) => `.picker:has(input[name="tier"][value="${plan}"]:checked) .guests-of.of-${plan}`).join(", ");

export const GIFT_CSS = `
.landing.gift main { overflow-x: clip; }
.landing.gift main > .giving { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 5fr); align-items: start; gap: clamp(32px, 6vw, 88px); margin-block: 24px 96px; }
.giving h1 { margin: 0; color: var(--fg); font: 300 clamp(42px, 4.6vw, 68px)/1.02 var(--font-display); letter-spacing: normal; text-transform: none; text-wrap: balance; }
.giving .lede { max-width: 30em; margin: 16px 0 0; }
.giving .preview { position: sticky; top: 24px; }
.giving .present { max-width: min(460px, 92svh); }
.giving .hint { margin: 0; color: var(--muted); font: 400 14px/1.5 var(--font); text-align: center; }
.giving form { margin: 0; padding: 28px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.giving form fieldset { margin: 0; }
.giving form > label { display: block; margin: 20px 0 0; color: var(--fg); font: 600 15px/1.4 var(--font); }
.giving form > label small { color: var(--muted); font: inherit; font-weight: 400; }
.giving form > label :is(input, textarea) { display: block; box-sizing: border-box; width: 100%; max-width: none; min-height: 52px; margin: var(--space-sm) 0 0; padding: 14px; border-color: var(--hairline-strong); font: 400 17px/1.4 var(--font); }
.giving form textarea { min-height: 96px; resize: vertical; }
.giving form button[type="submit"] { width: 100%; min-height: 52px; margin: var(--space-lg) 0 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
.giving .quote { margin: var(--space-md) 0 0; color: var(--muted); font: 400 15px/1.4 var(--font); }
.giving .quote b { margin-right: 6px; color: var(--fg); font: 500 34px/1 var(--mono); letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }
.giving .small { margin: 14px 0 0; color: var(--muted); font: 400 14px/1.5 var(--font); text-wrap: pretty; }
.giving .guests-of { display: none; }
${guestsOfSize} { display: inline; }
.landing.gift main > .giving.sent { grid-template-columns: minmax(0, 720px); justify-content: center; gap: 0; text-align: center; }
.giving.sent .preview { position: static; }
.giving.sent .lede { margin-inline: auto; }
.giving.sent .letter { text-align: left; }
.giving a.another { display: inline-flex; align-items: center; justify-content: center; min-height: 52px; margin-top: 28px; padding: 0 28px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); text-decoration: none; }
.giving a.another:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
@media (max-width: 899px) {
  .landing.gift main > .giving { grid-template-columns: minmax(0, 1fr); gap: 20px; margin-top: var(--space-sm); }
  .giving .preview { position: static; }
  .giving form { padding: 20px; }
}
${SIZE_PICKER_CSS}${PRESENT_CSS}`;
