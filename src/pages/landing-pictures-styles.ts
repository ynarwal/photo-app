export const LANDING_PICTURES_CSS = `
.landing .desk { position: relative; min-height: 530px; overflow: hidden; background: var(--surface-2); }
.landing .card { position: absolute; z-index: 1; box-sizing: border-box; max-width: 88%; margin: 0; padding: 18px 20px 14px; border: 0; border-radius: var(--radius-button); background: var(--print-white); box-shadow: 0 10px 20px -6px rgba(0, 0, 0, 0.45); color: #1b1b1b; transform: translate(var(--x, 0px), var(--y, 0px)) rotate(var(--turn)); }
.landing [data-scripted] .card { cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.landing .card.held { cursor: grabbing; box-shadow: 0 26px 40px -10px rgba(0, 0, 0, 0.55); }
.landing .card p { max-width: 15em; margin: 0; color: #1b1b1b; font: 400 19px/1.35 var(--font); overflow-wrap: anywhere; }
.landing .card footer { display: flex; justify-content: space-between; gap: var(--space-md); margin-top: 10px; color: #585858; font: 400 14px/1.4 var(--font); }
.landing .note-0 { --turn: -4deg; left: 6%; top: 40px; }
.landing .card.voice { --turn: 3deg; right: 6%; top: 158px; }
.landing .note-1 { --turn: 2deg; left: 7%; top: 274px; }
.landing .card.yours { --turn: -3deg; right: 7%; top: 316px; }
.landing .voice-wave { position: relative; display: block; width: 180px; margin: 0; }
.landing .voice-wave .wave { display: block; width: 180px; height: 40px; }
.landing .wave.unheard { color: color-mix(in srgb, #1b1b1b 28%, transparent); }
.landing .wave.heard { position: absolute; inset: 0; color: #035d57; clip-path: inset(0 calc(100% - 100% * var(--heard)) 0 0); }
.landing .voice-wave input[type="range"] { position: absolute; inset: -4px 0; width: 100%; height: 48px; min-height: 48px; margin: 0; padding: 0; border: 0; opacity: 0; cursor: ew-resize; touch-action: none; }
.landing .voice-wave:has(:focus-visible) { outline: 2px solid #1b1b1b; outline-offset: 4px; }
.landing .voice-time { font: 500 14px/1.4 var(--mono); font-variant-numeric: tabular-nums; }
.landing .pen { position: absolute; left: 16px; right: 16px; bottom: 16px; z-index: 1; margin: 0; padding: 14px 16px 16px; border-radius: var(--radius-control); background: var(--raised); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25); }
.landing .pen label { margin: 0 0 8px; color: var(--fg); font: 600 15px/1.3 var(--font); }
.landing .pen div { display: flex; gap: var(--space-xs); }
.landing .pen input { flex: 1; min-width: 0; max-width: none; margin: 0; }
.landing .pen button { flex: none; width: auto; min-height: 52px; margin: 0; padding: 0 20px; }
.landing .originals .tray { box-sizing: border-box; padding: var(--space-md); }
.landing .viewer { display: flex; flex-direction: column; height: 100%; overflow: hidden; border-radius: var(--radius-button); background: var(--photo-ground); color: #e8e8e8; box-shadow: var(--shadow-1); }
.landing .glass { position: relative; aspect-ratio: 1; overflow: hidden; touch-action: pan-y; }
.landing [data-scripted] .glass { cursor: crosshair; }
.landing .glass:focus-visible { outline: none; }
.landing .glass:focus-visible::after { content: ""; position: absolute; inset: 0; outline: 3px solid var(--gold); outline-offset: -3px; box-shadow: inset 0 0 0 5px var(--photo-ground); pointer-events: none; }
.landing .glass-photo { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .lens { position: absolute; left: 0; top: 0; width: 140px; height: 140px; overflow: hidden; border-radius: 50%; background: var(--photo-ground); box-shadow: 0 0 0 5px var(--print-white), 0 14px 34px rgba(0, 0, 0, 0.45); pointer-events: none; }
.landing .lens img { display: block; max-width: none; transform-origin: 0 0; }
.landing .viewer-bar { display: flex; flex: none; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 52px; padding: 0 var(--space-md); font: 600 15px/1.2 var(--font); }
.landing .viewer-bar b { flex: none; font-weight: 600; }
.landing .viewer-hint { color: #b4b4b4; font: 400 14px/1.4 var(--font); }
.landing .viewer-bar svg { width: 20px; height: 20px; }
.landing [data-scripted] .viewer-bar svg { display: none; }
@media (min-width: 600px) and (max-width: 899px) { .landing .glass { aspect-ratio: 4 / 3; } }
@media (prefers-reduced-motion: no-preference) {
  .landing .card.new { animation: note-drop 420ms var(--ease); }
}
@media (prefers-reduced-motion: reduce) {
  .landing .card.new { animation: note-fade 200ms; }
}
@keyframes note-drop { from { opacity: 0; transform: translateY(140px) rotate(14deg) scale(1.2); } }
@keyframes note-fade { from { opacity: 0; } }
@media (min-width: 900px) {
  .landing .desk { min-height: 580px; }
  .landing .originals .tray { padding: var(--space-lg); }
  .landing .lens { width: 168px; height: 168px; }
  .landing .glass { flex: 1; min-height: 300px; aspect-ratio: auto; }
}
`;
