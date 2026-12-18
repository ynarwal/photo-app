export const BAR_CSS = `
#status { margin: 0; padding: 4px 10px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--muted); font: 500 12px/1.4 var(--mono); font-variant-numeric: tabular-nums; }
body.event #bar::before { content: ""; display: none; position: absolute; left: 0; top: -1px; width: calc(var(--sent, 0) * 100%); height: 2px; background: var(--gold); transition: width var(--dur-base) var(--ease); }
body.event #bar:has(#status:not([hidden]))::before { display: block; }
@media (min-width: 900px) { body.event #bar { left: auto; right: max(var(--space-lg), calc(50% - var(--photos) / 2 + var(--space-lg))); bottom: calc(var(--space-lg) + env(safe-area-inset-bottom)); display: block; padding: 0; background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; border-top: 0; } body.event #bar:has(#status:not([hidden]))::before { display: none; } }
body.event #add:active { transform: scale(0.94); filter: brightness(0.85); }
body.event #camera { grid-column: 3; grid-row: 1; justify-self: start; display: grid; place-items: center; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 1px solid var(--hairline); border-radius: var(--radius-pill); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); transition: transform 0.1s, filter 0.1s; }
body.event #camera svg { width: 20px; height: 20px; }
body.event #camera:active { transform: scale(0.94); filter: brightness(0.85); box-shadow: none; }
@media (prefers-reduced-motion: reduce) { body.event #camera { transition: none; } body.event #camera:active { transform: none; } }
@media (min-width: 900px) { body.event #camera { display: none; } }
@media (max-width: 379px) { body.event #top .actions { padding: 0 var(--space-sm); } }
@media (max-width: 899px) {
  body.event #top .actions .action-label { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
body.event #progress { position: absolute; left: var(--space-md); right: var(--space-md); bottom: 100%; display: flex; flex-direction: column; align-items: center; gap: var(--space-sm); padding-bottom: var(--space-sm); pointer-events: none; }
@media (min-width: 900px) { body.event #progress { left: auto; right: 0; align-items: flex-end; width: max-content; max-width: calc(100vw - 48px); } }
body.event #progress > * { pointer-events: auto; }
#flash { position: fixed; inset: 0; z-index: 4; background: var(--print-white); opacity: 0; pointer-events: none; }
#flash.on { opacity: 0.4; }
#shutter-hint { display: none; position: absolute; bottom: calc(100% + var(--space-sm)); left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); margin: 0; padding: 12px 18px; border-radius: var(--radius-pill); background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font: 600 14px/20px var(--font); text-align: center; pointer-events: none; box-shadow: var(--shadow-2); }
#shutter-hint.shown { display: block; }
@media (min-width: 900px) { body.event #shutter-hint { left: auto; right: 0; transform: none; } }
@media (prefers-reduced-motion: reduce) { body.event #add { transition: none; } body.event #add:active { transform: none; } }
`;
