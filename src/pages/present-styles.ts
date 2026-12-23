type Shot = { x: number; y: number; turn: number };

const SHOTS: Shot[] = [
  { x: -31, y: -34, turn: -11 },
  { x: -12, y: -38, turn: 5 },
  { x: 10, y: -37, turn: -6 },
  { x: 30, y: -33, turn: 9 },
  { x: -38, y: -14, turn: 7 },
  { x: 38, y: -13, turn: -8 },
  { x: -22, y: -21, turn: -5 },
  { x: 22, y: -21, turn: 6 },
  { x: 0, y: -23, turn: 3 },
];
const places = SHOTS.map(({ x, y, turn }, i) => `.present .shots img:nth-child(${i + 1}) { --x: ${x}cqw; --y: ${y}cqw; --r: ${turn}deg; --d: ${120 + i * 45}ms; }`).join("\n");
const WRAPPED = "[data-scripted] .present:not(.open)";

export const PRESENT_CSS = `
.present { container-type: inline-size; position: relative; width: 100%; max-width: min(620px, 92svh); aspect-ratio: 1; margin: 0 auto; --ribbon: url(/e/demo/scenes/ribbon.svg) 50% / cover; --paper: url(/e/demo/scenes/wrapping.svg) 50% 100% / 44cqw; }
.present > *, .present .pack > *, .present .shots > * { position: absolute; }
.present .pack { inset: 0; z-index: 30; pointer-events: none; transform-origin: 50% 100%; transition: transform 460ms cubic-bezier(0.34, 1.2, 0.5, 1); }
.present .floor { left: 24cqw; bottom: 4cqw; width: 52cqw; height: 5cqw; border-radius: 50%; background: rgb(0 0 0 / 0.22); filter: blur(2cqw); }
.present .box { left: 28cqw; bottom: 6cqw; width: 44cqw; height: 27cqw; border-radius: 0.8cqw; background: var(--paper); box-shadow: inset -7cqw 0 8cqw -4cqw rgb(60 30 0 / 0.16); }
.present :is(.box, .lid)::before { content: ""; position: absolute; left: 50%; top: 0; bottom: 0; width: 5.4cqw; margin-left: -2.7cqw; background: var(--ribbon); }
.present .lid { left: 26cqw; bottom: 31cqw; z-index: 2; width: 48cqw; height: 8.4cqw; border-radius: 0.8cqw; background: var(--paper); box-shadow: 0 0.8cqw 1.2cqw rgb(0 0 0 / 0.18), inset -7cqw 0 8cqw -4cqw rgb(60 30 0 / 0.12); transform: translate(33cqw, 11cqw) rotate(74deg); transition: transform 620ms cubic-bezier(0.34, 1.2, 0.5, 1); }
.present .bow { position: absolute; left: 50%; bottom: 100%; width: 24cqw; height: 11cqw; margin-left: -12cqw; }
.present .tag { right: 17cqw; bottom: 13cqw; z-index: 4; width: 25cqw; filter: drop-shadow(0 0.4cqw 0.8cqw rgb(0 0 0 / 0.24)); opacity: 0; transform: rotate(20deg) translateY(4cqw); transform-origin: 0 50%; transition: opacity 200ms, transform 400ms var(--ease); }
.present .tag > span { display: block; padding: 2.6cqw 2.4cqw 2.6cqw 5cqw; border-radius: 0.8cqw; clip-path: polygon(3.4cqw 0, 100% 0, 100% 100%, 3.4cqw 100%, 0 50%); background: var(--print-white); color: #5c5c5c; font: 400 max(11px, 2.2cqw)/1.25 var(--font); }
.present .tag b { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 3; color: var(--ink); font-weight: 600; overflow-wrap: anywhere; }
.present .shots { inset: 0; z-index: 20; }
.present .shots img { left: 50%; top: 58%; width: 19cqw; height: 19cqw; margin: -9.5cqw; border-radius: 0.6cqw; object-fit: cover; box-shadow: 0 0 0 0.9cqw var(--print-white), 0 1.4cqw 3cqw rgb(0 0 0 / 0.25); transform: translate(var(--x), var(--y)) rotate(var(--r)); transition: transform 760ms cubic-bezier(0.34, 1.35, 0.5, 1) var(--d), opacity 120ms var(--d); }
${places}
.present .bit { left: 50%; top: 52%; z-index: 25; width: 1.5cqw; height: 2.3cqw; border-radius: 0.3cqw; opacity: 0; pointer-events: none; }
.present .letter { left: 22cqw; bottom: 29cqw; z-index: 28; box-sizing: border-box; width: 56cqw; min-height: 24cqw; padding: 3.6cqw 4.2cqw 7cqw; border-radius: 1.2cqw; background: var(--print-white); color: var(--ink); box-shadow: 0 0 0 1px rgb(0 0 0 / 0.06), 0 2.4cqw 6cqw rgb(0 0 0 / 0.28); overflow-wrap: anywhere; transition: transform 560ms cubic-bezier(0.34, 1.3, 0.64, 1) 560ms, opacity 200ms 560ms; }
.present .letter p { margin: 0; color: inherit; }
.present .letter .letter-title { font: 300 max(21px, 5.6cqw)/1.05 var(--font-display); text-wrap: balance; }
.present .letter .letter-note { margin-top: 1.6cqw; color: #585858; font: 400 max(13px, 2.7cqw)/1.4 var(--font); white-space: pre-line; }
.present .letter .letter-note:empty { display: none; }
.present button.wrapping { inset: 0; z-index: 40; width: 100%; min-height: 0; height: 100%; margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: none; box-shadow: none; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.present button.wrapping:active { transform: none; }
.present button.wrapping:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
.present .letter :is(.letter-title, .letter-note):not(:empty) { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 4; }
.present .letter .letter-note:not(:empty) { -webkit-line-clamp: 6; }
@container (max-width: 400px) { .present .letter { left: 4cqw; width: 74cqw; } .present .letter .letter-note:not(:empty) { -webkit-line-clamp: 4; } }
${WRAPPED} .pack { transform: translateY(-8cqw) scale(1.3); }
${WRAPPED} .lid { transform: none; }
${WRAPPED} .tag { opacity: 1; transform: rotate(7deg); }
${WRAPPED} .shots img { opacity: 0; transform: translate(0, 6cqw) scale(0.4); transition: transform 420ms var(--ease), opacity 160ms; }
${WRAPPED} .letter { opacity: 0; transform: translateY(26cqw) scale(0.7); transition: transform 300ms var(--ease), opacity 160ms; }
@media (hover: hover) { ${WRAPPED}:hover .lid { transform: translateY(-1.4cqw) rotate(1.5deg); } ${WRAPPED}:hover .tag { transform: rotate(3deg); } }
.present.open .bit { animation: fling 1500ms cubic-bezier(0.15, 0.7, 0.4, 1) var(--d) both; }
@keyframes fling { 0% { opacity: 0; transform: translate(0, 0) rotate(0); } 8% { opacity: 1; } 45% { opacity: 1; transform: translate(var(--x), var(--y)) rotate(calc(var(--r) * 0.6)); } 100% { opacity: 0; transform: translate(calc(var(--x) * 1.15), calc(var(--y) + 34cqw)) rotate(var(--r)); } }
@media (prefers-reduced-motion: reduce) { .present :is(.pack, .lid, .tag, .letter, .shots img) { transition: opacity 160ms !important; } .present .bit { display: none; } }
@media (forced-colors: active) { .present .letter { border: 1px solid CanvasText; } }
`;
