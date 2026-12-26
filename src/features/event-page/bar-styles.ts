import { BOTTOM_BAR_SCREEN, FLOATING_BAR_SCREEN, LAPTOP_SCREEN, SHORT_SCREEN } from "./short-screen";

export const BAR_CSS = `
@media ${BOTTOM_BAR_SCREEN} {
  html:has(body.event :focus-visible) { scroll-padding-bottom: calc(112px + env(safe-area-inset-bottom)); }
  html:has(body.event.selecting :focus-visible) { scroll-padding-bottom: calc(160px + env(safe-area-inset-bottom)); }
}
#status { margin: 0; padding: 4px 10px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--muted); font: 500 12px/1.4 var(--mono); font-variant-numeric: tabular-nums; }
.uploading[data-state="preparing"] .cloud .ring { stroke: var(--muted); }
.uploading[data-state="preparing"] .cloud g { opacity: 0.35; }
body.event #bar::before { content: ""; display: none; position: absolute; left: 0; top: -1px; width: calc(var(--sent, 0) * 100%); height: 2px; background: var(--gold); transition: width var(--dur-base) var(--ease); }
body.event #bar:has(#status:not([hidden]))::before { display: block; }
@media ${FLOATING_BAR_SCREEN} { body.event #bar { left: auto; right: calc(env(safe-area-inset-right) + max(var(--space-lg), calc(50% - var(--photos) / 2 + var(--space-lg)))); bottom: calc(var(--space-lg) + env(safe-area-inset-bottom)); display: block; padding: 0; background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; border-top: 0; } body.event #bar:has(#status:not([hidden]))::before { display: none; } }
@media ${SHORT_SCREEN} { body.event #bar { padding-bottom: calc(26px + env(safe-area-inset-bottom)); } }
@media ${BOTTOM_BAR_SCREEN} {
  body.event #bar { grid-template-rows: 72px auto; row-gap: 3px; padding-bottom: calc(7px + env(safe-area-inset-bottom)); }
  body.event #bar::after { content: "\\a0"; grid-row: 2; font: 600 13px/16px var(--font); }
}
body.event #add { position: relative; }
.add-label { position: absolute; top: calc(100% + 3px); left: 50%; transform: translateX(-50%); padding: 0 var(--space-sm); color: var(--fg); font: 600 13px/16px var(--font); white-space: nowrap; }
@media ${SHORT_SCREEN} { .add-label { top: calc(100% + 4px); padding: 3px 10px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); } }
@media ${LAPTOP_SCREEN} { .add-label { display: none; } }
body.event #add:active { transform: scale(0.94); filter: brightness(0.85); }
#try-out { margin-block: var(--space-sm) var(--space-md); color: var(--muted); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
#try-out strong { color: var(--fg); font-weight: 600; }
#before-start { grid-column: 1 / -1; grid-row: 1; place-self: center; max-width: min(17rem, calc(100% - 128px)); margin: 0; color: var(--muted); font: 400 13px/18px var(--font); text-align: center; text-wrap: balance; }
#before-start strong { display: block; color: var(--fg); font-weight: 600; }
@media ${FLOATING_BAR_SCREEN} { #before-start { max-width: 17rem; padding: 12px 16px; border-radius: var(--radius-control); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); box-shadow: var(--shadow-2); } }
@media ${SHORT_SCREEN} { #before-start { max-width: 144px; padding: 10px 12px; } }
body.event #camera { grid-column: 3; grid-row: 1; justify-self: start; display: grid; place-items: center; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 1px solid var(--hairline); border-radius: var(--radius-pill); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); transition: transform 0.1s, filter 0.1s; }
body.event #camera svg { width: 20px; height: 20px; }
body.event #camera:active { transform: scale(0.94); filter: brightness(0.85); box-shadow: none; }
@media (prefers-reduced-motion: reduce) { body.event #camera { transition: none; } body.event #camera:active { transform: none; } }
@media ${LAPTOP_SCREEN} { body.event #camera { display: none; } }
@media ${SHORT_SCREEN} { body.event #bar { display: flex; flex-direction: row-reverse; } }
@media (max-width: 379px) { body.event #top .actions { padding: 0 var(--space-sm); } }
@media ${BOTTOM_BAR_SCREEN} {
  body.event #top .actions .action-label { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
body.event #progress { position: absolute; left: var(--space-md); right: var(--space-md); bottom: 100%; display: flex; flex-direction: column; align-items: center; gap: var(--space-sm); padding-bottom: var(--space-sm); pointer-events: none; }
@media ${FLOATING_BAR_SCREEN} { body.event #progress { left: auto; right: 0; align-items: flex-end; width: max-content; max-width: calc(100vw - 48px); } }
body.event #progress > * { pointer-events: auto; }
#flash { position: fixed; inset: 0; z-index: 4; background: var(--print-white); opacity: 0; pointer-events: none; }
#flash.on { opacity: 0.4; }
body.event #toast { bottom: calc(118px + env(safe-area-inset-bottom)); }
body.event:has(:where(#status:not([hidden]))) #toast { bottom: calc(164px + env(safe-area-inset-bottom)); }
body.event:has(:where(#status button)) #toast { bottom: calc(192px + env(safe-area-inset-bottom)); }
@media (max-width: 599px) { body.event.selecting #toast { bottom: calc(152px + env(safe-area-inset-bottom)); } }
@media (max-width: 359px) { body.event.selecting #toast { bottom: calc(204px + env(safe-area-inset-bottom)); } }
#viewer > #toast { top: calc(var(--caption-height, 4px) + 8px); bottom: auto; }
#viewer:not(:has(#comments-panel.open)) > #toast { pointer-events: none; }
#viewer > #toast #toast-dismiss { pointer-events: auto; }
@media ${SHORT_SCREEN} and (max-width: 899px) { #viewer > #toast { max-width: calc(100vw - 312px); } }
@media (min-width: 900px) { #viewer:has(#comments-panel) > #toast { left: calc((100vw - 22rem) / 2); max-width: calc(100vw - 22rem - 160px); } }
#drop-hint { position: fixed; z-index: 5; left: 50%; bottom: calc(112px + env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); margin: 0; padding: 12px 18px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font: 600 14px/20px var(--font); text-align: center; pointer-events: none; box-shadow: var(--shadow-2); }
body.event:has(#drop-hint:not([hidden])) #add { outline: 2px solid var(--fg); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { body.event #add { transition: none; } body.event #add:active { transform: none; } }
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: normal; white-space: nowrap; padding: 8px calc(env(safe-area-inset-right) + max(var(--space-md), calc((100% - var(--column)) / 2))) calc(8px + env(safe-area-inset-bottom)) calc(env(safe-area-inset-left) + max(var(--space-md), calc((100% - var(--column)) / 2))); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline); }
#selectbar[hidden] { display: none; }
body.event.selecting { padding-bottom: calc(160px + env(safe-area-inset-bottom)); }
#selectbar span { flex-basis: 100%; text-align: center; font: 600 13px/18px var(--font); font-variant-numeric: tabular-nums; }
#selectbar button { width: auto; min-height: 44px; margin: 0; padding: 8px 16px; }
#selectbar button.icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; }
#selectbar button.icon svg { width: 22px; height: 22px; }
#selectbar button.busy::after { content: ""; display: inline-block; width: 14px; height: 14px; margin-left: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { #selectbar button.busy::after { animation-duration: 2s; } }
@media (max-width: 599px) {
  #selectbar { justify-content: flex-start; row-gap: 4px; }
  #selectbar #select-cancel { order: 1; }
  #selectbar #selected-count { order: 2; flex: 1; text-align: start; }
  #selectbar #select-all { order: 3; }
  #selectbar::after { content: ""; order: 4; flex-basis: 100%; }
  #selectbar :is(#selected-share, #selected-delete, #selected-download) { order: 5; flex: 1 1 auto; padding-inline: 12px; }
}
`;
