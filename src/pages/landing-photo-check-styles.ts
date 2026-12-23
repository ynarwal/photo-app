export const PHOTO_CHECK_CSS = `
.landing .photo-check .tray { position: relative; display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-lg) var(--space-sm); padding: var(--space-md) 16px var(--space-lg); }
.landing .photo-check figure { display: flex; flex-direction: column; min-width: 0; margin: 0; }
.landing .photo-check figcaption { display: grid; margin-bottom: 12px; color: var(--muted); font: 400 13px/20px var(--font); }
.landing .photo-check figcaption [hidden] { display: none; }
.landing .photo-check figcaption b { color: var(--fg); font: 600 15px/20px var(--font); }
.landing .photo-check .statue { display: block; width: 100%; height: 100%; }
.landing .check-venue { grid-column: 1 / -1; grid-row: 1; }
.landing .check-slide { position: relative; aspect-ratio: 16 / 9; border-radius: 8px; background: var(--photo-ground); box-shadow: var(--shadow-2); overflow: hidden; }
.landing .check-slide > * { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.landing .check-venue { overflow: hidden; }
.landing .check-venue .crowd { position: relative; z-index: 1; height: 74px; margin-top: -74px; fill: #1b1b1b; }
.landing .check-venue .crowd .arms { stroke: #1b1b1b; }
.landing .check-slide .statue { opacity: 0; transform: scale(0.94); }
.landing [data-on-screen="statue"] .check-slide .statue { opacity: 1; transform: none; transition: opacity var(--dur-develop) var(--ease), transform var(--dur-develop) var(--ease); }
.landing [data-on-screen="statue"] .check-slide img { opacity: 0; }
.landing .photo-check .device { display: grid; flex: 1; box-sizing: border-box; width: 100%; padding: 6px; border-radius: var(--radius-sheet); }
.landing .check-phone { box-sizing: border-box; min-width: 0; padding: 18px 10px 12px; border-radius: calc(var(--radius-sheet) - 6px); background: var(--bg); color: var(--fg); }
.landing .check-send { display: grid; align-content: start; gap: 4px; }
.landing .check-send button { position: relative; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: 0; background: var(--line); aspect-ratio: 1; }
.landing .check-send button:active { filter: brightness(0.8); }
.landing .check-send button:focus-visible { z-index: 1; outline: 3px solid var(--fg); outline-offset: 2px; }
.landing .check-send img { display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .check-clock { position: absolute; right: 6px; bottom: 6px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: rgba(15, 15, 15, 0.72); color: #e8e8e8; opacity: 0; transition: opacity var(--dur-fast) var(--ease); }
.landing .check-clock svg { width: 16px; height: 16px; }
.landing [data-statue="waiting"] .check-clock { opacity: 1; }
.landing .check-host .check-phone { display: grid; }
.landing .check-host .check-phone > * { grid-area: 1 / 1; }
.landing .check-host p { margin: 0; }
.landing .check-host .check-title { font: 600 17px/22px var(--font); }
.landing .check-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 12px 0; font: 600 15px/20px var(--font); }
.landing .check-row .statue { flex: none; width: 56px; height: 56px; border-radius: var(--radius-button); }
.landing .check-row small { display: block; color: var(--muted); font: 400 13px/20px var(--font); }
.landing .check-host button { width: 100%; margin: 0 0 8px; padding: 0; }
.landing .check-done:focus { outline: none; }
.landing .check-done p:not(.check-title) { margin-top: 8px; color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }
.landing [data-statue="waiting"] .check-done, .landing .photo-check:not([data-statue="waiting"]) .check-waiting { visibility: hidden; }
.landing [data-statue="none"] .check-decided, .landing .photo-check:not([data-statue="none"]) .check-none { display: none; }
.landing .photo-check:not([data-statue="approved"]) .check-approved, .landing .photo-check:not([data-statue="deleted"]) .check-deleted { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .landing .check-waiting { transition: opacity var(--dur-base) var(--ease), transform var(--dur-base) var(--ease); }
  .landing .photo-check:not([data-statue="waiting"]) .check-waiting { opacity: 0; transform: translateY(12px); transition: none; }
}
@media (prefers-reduced-motion: reduce) { .landing .check-slide .statue { transform: none; } }
@media (min-width: 900px) {
  .landing .photo-check .tray { grid-template-columns: 180px minmax(0, 1fr) 220px; gap: 32px; padding: 40px; }
  .landing .check-venue { grid-column: 2; align-self: center; }
  .landing :is(.check-guest, .check-host) { grid-row: 1; }
  .landing .photo-check .device { padding: 10px; border-radius: 44px; }
  .landing .check-phone { padding: 24px 12px 20px; border-radius: 34px; }
  .landing .photo-check figcaption { font-size: 15px; }
  .landing .photo-check figcaption b { font-size: 17px; }
}
@media (min-width: 1200px) { .landing .photo-check .tray { grid-template-columns: 200px minmax(0, 1fr) 240px; gap: 40px; padding: 56px 48px; } }
`;
