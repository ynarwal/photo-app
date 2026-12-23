export const REELS_CSS = `
@media (pointer: fine) { body:not(.selecting) #grid button.open[data-clip] { cursor: pointer; } }
#reels { color-scheme: dark; --bg: #0f0f0f; --fg: #e8e8e8; --raised: #1f1f1f; --surface-2: #282828; --surface-3: #3a3a3a; --muted: #b4b4b4; --faint: #989898; --dim: #5c5c5c; --line: #303030; --accent: var(--fg); --accent-fg: var(--bg); --danger-text: #f37e61; --hairline: rgba(255, 255, 255, 0.12); --hairline-strong: rgba(255, 255, 255, 0.2); --toast-material: rgba(58, 58, 58, 0.92); --scrim: rgba(0, 0, 0, 0.62); --shadow-sheet: 0 -1px 0 rgba(255, 255, 255, 0.12), 0 -20px 60px -20px rgba(0, 0, 0, 0.8); }
#reels { --side: 0px; width: 100%; max-width: 100vw; height: 100vh; height: 100dvh; max-height: 100vh; max-height: 100dvh; margin: 0; padding: 0; border: 0; overflow: hidden; overscroll-behavior: contain; background: var(--photo-ground); color: var(--fg); }
#reels::backdrop { background: var(--photo-ground); }
#reels-strip { position: absolute; inset: 0; display: flex; overflow-x: auto; overflow-y: hidden; overscroll-behavior: contain; scroll-snap-type: x mandatory; scrollbar-width: none; touch-action: pan-x pan-y; }
#reels-strip > * { flex: 0 0 100%; min-width: 0; height: 100%; scroll-snap-align: center; scroll-snap-stop: always; }
#reels-list { position: relative; overflow-x: hidden; overflow-y: scroll; overscroll-behavior: auto contain; scroll-snap-type: y mandatory; scrollbar-width: none; -webkit-tap-highlight-color: transparent; }
:is(#reels-strip, #reels-list)::-webkit-scrollbar { display: none; }
.reels-side { padding: 0 var(--side); }
.reels-side .reel-still:not([src]) { visibility: hidden; }
#reels-room { height: calc(var(--total, 1) * 100%); }
.reel-slide, .reel-video { position: absolute; top: calc(var(--place) * 100%); left: var(--side); width: calc(100% - 2 * var(--side)); height: 100%; }
.reel-slide { contain: strict; scroll-snap-align: start; scroll-snap-stop: always; }
.reel-still, .reel-video { object-fit: contain; }
.reel-still { display: block; width: 100%; height: 100%; }
:is(.reel-slide, .reel-video)[data-fit="cover"], [data-fit="cover"] > .reel-still { object-fit: cover; }
.reel-video { pointer-events: none; }
.reel-video:not(.has-frame) { opacity: 0; }
.reel-video[hidden] { display: none; }
#reels-over { position: absolute; inset: 0; isolation: isolate; width: 100%; margin: 0 auto; pointer-events: none; }
#reels-over::after { content: ""; position: absolute; inset: auto 0 0; z-index: -1; height: 40%; background: linear-gradient(transparent, rgba(0, 0, 0, 0.62)); }
#reels-over :is(button, a) { pointer-events: auto; -webkit-tap-highlight-color: transparent; }
#reels :is(button, a):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
#reels .round { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: var(--toast-material); box-shadow: none; color: var(--fg); }
:is(#reels-over, #reels-left, #reels-right) svg { width: 22px; height: 22px; }
#reels-close { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: calc(12px + env(safe-area-inset-left)); }
.reels-playback { position: absolute; top: calc(12px + env(safe-area-inset-top)); right: calc(12px + env(safe-area-inset-right)); display: flex; gap: var(--space-sm); }
#reels .round span { display: flex; }
#reels-play[aria-label="Pause"] .play, #reels-play:not([aria-label="Pause"]) .pause, #reels-sound[aria-pressed="true"] .muted, #reels-sound[aria-pressed="false"] .sound { display: none; }
.reels-rail { position: absolute; right: calc(8px + env(safe-area-inset-right)); bottom: calc(24px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: var(--space-xs); }
.reels-rail > * { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 56px; min-height: 52px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: transparent; box-shadow: none; color: var(--fg); font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; text-decoration: none; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.56)); }
.reels-rail > [hidden] { display: none; }
.reels-rail svg { width: 26px; height: 26px; }
.reels-rail > :active { background: var(--hairline); }
@media (hover: hover) { .reels-rail > :hover { background: var(--hairline); } }
#reels-like[aria-pressed="true"] svg { fill: currentColor; }
@media (prefers-reduced-motion: no-preference) { #reels-like[aria-pressed="true"] svg { animation: like-pop 260ms var(--ease); } }
.reels-caption { position: absolute; left: calc(16px + env(safe-area-inset-left)); right: calc(80px + env(safe-area-inset-right)); bottom: calc(24px + env(safe-area-inset-bottom)); display: grid; gap: 2px; }
#reels-who { overflow: hidden; font: 600 17px/22px var(--font); text-overflow: ellipsis; white-space: nowrap; }
#reels-when { font: 500 13px/18px var(--mono); }
#reels-waiting { font: 600 13px/18px var(--font); }
.reels-track { position: absolute; inset: auto 0 0; height: 3px; overflow: hidden; background: var(--hairline-strong); }
#reels-progress { height: 100%; background: var(--fg); transform: scaleX(var(--played, 0)); transform-origin: left; }
@media (prefers-reduced-motion: no-preference) { #reels-progress.moving { transition: transform 260ms linear; } }
#reels-stopped, #reels-spinner { position: absolute; top: 50%; left: 50%; display: grid; place-items: center; width: 72px; height: 72px; margin: -36px 0 0 -36px; border-radius: 50%; }
#reels > #toast { top: calc(68px + env(safe-area-inset-top)); bottom: auto; }
#reels-stopped { background: var(--toast-material); }
#reels-stopped svg { width: 32px; height: 32px; fill: currentColor; }
#reels-spinner::before { content: ""; width: 32px; height: 32px; border: 3px solid var(--fg); border-right-color: transparent; border-radius: 50%; opacity: 0; animation: spin 800ms linear infinite, reels-late 1ms linear 500ms forwards; }
@keyframes reels-late { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { #reels-spinner::before { animation-duration: 2s, 1ms; } }
#reels-failed { position: absolute; top: 50%; left: 50%; width: min(20rem, calc(100% - 144px)); transform: translate(-50%, -50%); padding: var(--space-lg); border-radius: var(--radius-control); background: var(--toast-material); text-align: center; }
#reels-failed p { margin: 0 0 var(--space-md); font: 400 15px/1.6 var(--font); text-wrap: balance; }
#reels-failed a { display: flex; align-items: center; justify-content: center; min-height: 44px; border-radius: var(--radius-button); background: var(--fg); color: var(--bg); font: 600 15px/1 var(--font); text-decoration: none; }
#reels [hidden] { display: none; }
#reels-announce { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#reels-left, #reels-right { position: absolute; top: 50%; transform: translateY(-50%); -webkit-tap-highlight-color: transparent; }
#reels #reels-left { left: 12px; }
#reels #reels-right { right: 12px; }
.reels-steps { position: absolute; top: 50%; left: calc(100% + 26px); display: grid; gap: var(--space-sm); transform: translateY(-50%); }
@media (pointer: coarse) { .reels-steps { left: 0; opacity: 0; } #reels :is(#reels-left, #reels-right) { opacity: 0; } #reels :is(.reels-steps .round, #reels-left, #reels-right) { width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); } }
@media (min-width: 900px) and (min-height: 500px) {
  #reels { --side: 96px; }
  #reels-over { width: min(100% - 2 * var(--side), 100vh * var(--shape, 0.5625)); width: min(100% - 2 * var(--side), 100dvh * var(--shape, 0.5625)); min-width: 320px; }
  .reels-rail { right: auto; left: calc(100% + 20px); }
  .reels-caption { right: 16px; }
  .reels-steps { top: 30%; }
}
@media (hover: hover) and (min-width: 900px) and (min-height: 500px) { #reels { --side: 144px; } }
@media (hover: hover) and (max-width: 899px), (hover: hover) and (max-height: 499px) { #reels #reels-left { left: 76px; } #reels #reels-right { right: 76px; } .reels-steps { left: auto; right: 14px; top: 40%; } }
@media (hover: hover) and (max-width: 899px) and (max-height: 599px), (hover: hover) and (max-height: 499px) { .reels-steps { left: 14px; right: auto; top: 50%; } }
#reels-comments { overflow-wrap: anywhere; }
#reels-comments .comment { display: grid; grid-template-columns: 32px 1fr auto; column-gap: var(--space-sm); align-items: start; padding: var(--space-sm) 0; }
#reels-comments .avatar { grid-row: 1 / span 2; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: 1px solid var(--hairline); border-radius: 50%; background: var(--line); font: 600 13px/1 var(--font); }
#reels-comments p { grid-column: 2; grid-row: 1 / span 2; margin: 0; font: 400 15px/1.6 var(--font); }
#reels-comments .by { display: block; font: 600 14px/1.4 var(--font); }
#reels-comments time { grid-column: 3; grid-row: 1; color: var(--faint); font: 500 12px/20px var(--mono); }
#reels-comments button { grid-column: 2 / span 2; justify-self: start; width: auto; min-height: 44px; margin: 0 0 0 -10px; padding: 0 10px; border-color: transparent; background: transparent; box-shadow: none; color: var(--muted); font-size: 12px; }
#reels-comments-count { margin-left: 4px; color: var(--muted); font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; }
#reels-comment-form { display: flex; align-items: center; gap: var(--space-sm); margin-top: var(--space-sm); }
#reels-comment-form input { flex: 1; min-width: 0; margin: 0; border-radius: var(--radius-pill); font: 400 16px/1.25 var(--font); }
#reels-comment-form button { flex: none; width: auto; min-width: 72px; margin: 0; padding: 0 var(--space-md); }
`;
