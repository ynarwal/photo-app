import { BOTTOM_BAR_SCREEN, SHORT_SCREEN } from "./short-screen";

// The stage keeps equal space on opposite sides of the photo, so the photo stays in its centre and the zoom and flight maths hold.
export const VIEWER_PHONE_CSS = `#viewer .pill .phone-label { display: none; }
#viewer #more-btn { display: none; }
#more-sheet .more-choice { display: flex; align-items: center; gap: 12px; padding: 0 var(--space-md); text-align: left; }
#more-sheet .more-choice svg { flex: none; width: 22px; height: 22px; }
#more-sheet .danger { background: color-mix(in srgb, var(--void-red) 12%, transparent); color: var(--void-red); border-color: transparent; }
#more-sheet .danger:active { background: color-mix(in srgb, var(--void-red) 20%, transparent); }
@media (max-width: 899px) {
  #viewer .who-box { position: fixed; display: grid; align-content: center; gap: 2px 12px; pointer-events: none; }
  #viewer #who { font-size: 17px; line-height: 22px; }
  #viewer #when { font-size: 13px; line-height: 18px; }
  #viewer #position { display: block; color: var(--fg); font-size: 13px; line-height: 18px; white-space: nowrap; }
  #viewer .actions { display: grid; gap: 0; }
  #viewer .actions .pill, #viewer #comments-btn { width: auto; min-width: 0; height: 56px; padding: 0 2px; flex-wrap: wrap; align-content: center; gap: 4px; border-radius: var(--radius-control); }
  #viewer .actions .pill .label, #viewer .actions .pill .phone-label { display: block; flex: 0 0 100%; order: 2; font: 600 12px/14px var(--font); text-align: center; }
  #viewer #comments-btn-count { margin: 0; }
  #viewer #more-btn { display: flex; }
  #viewer:has(#more-btn) .actions :is(#use-as-cover, #add-to-album, #copy-link, #delete) { display: none; }
  #viewer-bar, #viewer .who-box { background: var(--photo-ground); }
  #viewer .actions { transition: opacity var(--dur-base) var(--ease); }
  #stage:not(.zoomed) ~ #viewer-bar, #stage:not(.zoomed) ~ #viewer-bar .who-box { background: none; }
  #stage:not(.zoomed) ~ #viewer-bar.away { opacity: 1; }
  #stage:not(.zoomed) ~ #viewer-bar.away .actions { opacity: 0; }
  #stage:not(.zoomed) ~ #viewer-bar .who-box { visibility: visible; }
}
@media ${BOTTOM_BAR_SCREEN} {
  #viewer { --caption-height: calc(68px + env(safe-area-inset-top)); --actions-height: calc(64px + env(safe-area-inset-bottom)); --photo-inset: max(var(--caption-height), var(--actions-height)); }
  #viewer #stage { padding-block: var(--photo-inset); }
  #viewer .who-box { inset: 0 0 auto; height: var(--caption-height); grid-template-columns: minmax(0, 1fr) auto; padding: env(safe-area-inset-top) calc(16px + env(safe-area-inset-right)) 0 calc(68px + env(safe-area-inset-left)); }
  #viewer #position { grid-area: 1 / 2 / span 2; align-self: center; }
  #viewer .info { height: var(--actions-height); padding: 4px 8px calc(4px + env(safe-area-inset-bottom)); }
  #viewer .actions { flex: 1; max-width: 32rem; margin: 0 auto; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
  #viewer #highlight-note { bottom: calc(var(--actions-height) + 12px); }
}
@media ${SHORT_SCREEN} and (max-width: 899px) {
  #viewer #stage { margin-inline: 144px; }
  #viewer-bar { top: 0; left: auto; }
  #viewer .who-box { top: 68px; left: calc(12px + env(safe-area-inset-left)); width: 120px; }
  #viewer .info { height: 100%; padding: 0 8px; }
  #viewer .actions { flex: none; width: 128px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  #viewer #next { right: 156px; }
  #viewer #prev { left: 156px; }
}
@media (max-width: 899px) and (prefers-reduced-motion: reduce) { #viewer .actions { transition: none; } }
`;
