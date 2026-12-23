// The controls sit in the box the video itself fills, the same box a photo's blurred stand-in gets.
export const VIEWER_VIDEO_CSS = `@media (pointer: fine) { body:not(.selecting) #grid button.open[data-clip] { cursor: pointer; } }
#slide-full video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; visibility: hidden; }
#slide-full video.shown.has-frame { visibility: visible; }
#video-controls { position: absolute; inset: 0; z-index: 1; margin: auto; width: min(100cqw, calc(100cqh * var(--ar-num, 1))); aspect-ratio: var(--ar-num, 1); min-width: 120px; min-height: 60px; pointer-events: none; }
#video-controls :is(button, a) { pointer-events: auto; }
#video-controls svg { width: 22px; height: 22px; }
.video-playback { position: absolute; right: 12px; bottom: 12px; display: flex; gap: var(--space-sm); }
#viewer .video-playback .round { position: static; }
.video-playback .round span { display: flex; }
#video-play[aria-label="Pause"] .play, #video-play:not([aria-label="Pause"]) .pause, #video-sound[aria-pressed="true"] .muted, #video-sound[aria-pressed="false"] .sound { display: none; }
.video-track { position: absolute; inset: auto 0 0; height: 3px; overflow: hidden; background: var(--hairline-strong); }
#video-progress { height: 100%; background: var(--fg); transform: scaleX(var(--played, 0)); transform-origin: left; }
@media (prefers-reduced-motion: no-preference) { #video-progress.moving { transition: transform 260ms linear; } }
#video-stopped, #video-spinner { position: absolute; top: 50%; left: 50%; display: grid; place-items: center; width: 72px; height: 72px; margin: -36px 0 0 -36px; border-radius: 50%; }
#video-stopped { background: var(--toast-material); }
#video-stopped svg { width: 32px; height: 32px; fill: currentColor; }
#video-spinner::before { content: ""; width: 32px; height: 32px; border: 3px solid var(--fg); border-right-color: transparent; border-radius: 50%; opacity: 0; animation: spin 800ms linear infinite, spinner-late 1ms linear 500ms forwards; }
@keyframes spinner-late { to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { #video-spinner::before { animation-duration: 2s, 1ms; } }
#video-failed { position: absolute; top: 50%; left: 50%; width: min(20rem, calc(100cqw - 32px)); transform: translate(-50%, -50%); padding: var(--space-md); border-radius: var(--radius-control); background: var(--toast-material); text-align: center; }
#video-failed p { margin: 0 0 var(--space-sm); font: 400 15px/1.5 var(--font); text-wrap: balance; }
#video-failed a { display: flex; align-items: center; justify-content: center; min-height: 44px; border-radius: var(--radius-button); background: var(--fg); color: var(--bg); font: 600 15px/1 var(--font); text-decoration: none; }
`;
