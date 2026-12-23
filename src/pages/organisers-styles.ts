import { PACK_PICKER_CSS } from "../features/plans";
import { FAN_CSS } from "./event-fan-styles";
import { OFFER_CSS } from "./offer-styles";

export const ORGANISERS_CSS = `${OFFER_CSS}${PACK_PICKER_CSS}${FAN_CSS}
.landing.organisers main > .org-top { margin-block: 40px 0; }
.org-top h1 { margin: 0; color: var(--fg); font: 200 clamp(46px, 7vw, 104px)/0.98 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; text-wrap: balance; }
.org-top p { max-width: 32em; margin: 24px 0 0; color: var(--muted); font: 400 clamp(17px, 1.5vw, 21px)/1.5 var(--font); text-wrap: pretty; }
.organisers .picker { max-width: 460px; }
.organisers .picker button[type="submit"] { min-width: 180px; min-height: 52px; margin: 0; padding: 0 28px; border-radius: var(--radius-button); font: 600 17px/1 var(--font); }
.landing.organisers .offer-words > .terms { max-width: 34em; margin: 16px 0 0; font-size: 14px; }
.organisers .looks { min-width: 0; margin: 24px 0 0; padding: 0; border: 0; }
.organisers .looks legend { margin: 0 0 var(--space-sm); padding: 0; color: var(--fg); font: 600 15px/1.4 var(--font); }
.organisers .looks label { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; margin: 0 8px 8px 0; padding: 0 14px 0 10px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); color: var(--fg); font: 500 15px/1 var(--font); cursor: pointer; }
.organisers .looks input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.organisers .looks i { width: 22px; height: 22px; border-radius: 50%; }
.organisers .looks label:has(:checked) { border-color: transparent; box-shadow: 0 0 0 2px var(--fg); }
.organisers .looks label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 4px; }
.days dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(24px, 4vw, 64px); margin: 40px 0 0; }
.days dl > div { padding-top: 16px; border-top: 2px solid var(--fg); }
.days dt { color: var(--fg); font: 300 34px/1.1 var(--font-display); }
.days dd { margin: 10px 0 0; color: var(--muted); font: 400 17px/1.5 var(--font); text-wrap: pretty; }
@media (max-width: 899px) {
  .landing.organisers main > .org-top { margin-top: 16px; }
  .organisers .picker { max-width: none; }
  .organisers .picker button[type="submit"] { width: 100%; }
  .days dl { grid-template-columns: minmax(0, 1fr); }
}
`;
