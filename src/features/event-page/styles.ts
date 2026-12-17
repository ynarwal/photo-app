export const EVENT_PAGE_CSS = `
button.open { display: block; width: 100%; min-height: 0; padding: 0; border: 0; border-radius: 0; background: var(--raised); margin: 0; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
button.open img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
figure[data-pending] { position: relative; }
figure[data-pending] button.open img { opacity: 0.5; }
small.pending { position: absolute; bottom: 6px; right: 6px; display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: rgba(0, 0, 0, 0.6); color: var(--print-white); pointer-events: none; }
small.pending svg { width: 18px; height: 18px; }
#album-tools { display: flex; gap: 8px; flex-wrap: wrap; padding-bottom: 8px; }
#album-tools button { width: auto; margin: 0; min-height: 44px; padding: 4px 14px; font-size: 14px; }
svg.sprite { position: absolute; }
body.switching #grid figure { opacity: 0.5; transition: opacity 150ms; }
body.switching #toolbar::after { content: ""; width: 16px; height: 16px; border: 2px solid var(--fg); border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { body.switching #toolbar::after { animation-duration: 2s; } }
#select-toggle { width: auto; min-height: 44px; margin: 0; padding: 0 12px; background: transparent; color: var(--muted); border: 0; font: 550 14px/1.2 var(--font); }
body.event :is(#select-toggle, #filter-btn):hover { background: var(--surface-2); color: var(--fg); }
body.selecting #select-toggle { display: none; }
body.selecting #bar, body.event.selecting #bar { display: none; }
button.open { position: relative; }
.check { display: none; position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--print-white); background: rgba(0, 0, 0, 0.35); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4), 0 1px 4px rgba(0, 0, 0, 0.5); align-items: center; justify-content: center; color: var(--print-white); }
.check svg { display: none; width: 16px; height: 16px; }
body.selecting .check { display: flex; }
button.open[aria-pressed="true"] .check { background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); }
button.open[aria-pressed="true"] .check svg { display: block; }
button.open img { transition: transform 0.1s; }
button.open img.thumb:not(.loaded) { opacity: 0; }
button.open img.thumb.fade { transition: transform 0.1s, opacity 150ms ease-out; }
button.open[aria-pressed="true"] img { transform: scale(0.88); }
@media (prefers-reduced-motion: reduce) { button.open img, button.open img.thumb.fade { transition: none; } }
@media (pointer: fine) {
  #grid button.open { cursor: zoom-in; }
  body.selecting #grid button.open { cursor: default; }
}
#grid button.open:focus-visible { outline-offset: -2px; }
button.open:active img { filter: brightness(0.8); }
#stage.zoomed { overflow-x: hidden; touch-action: none; }
#stage #slide-full { position: relative; }
#stage #full { position: relative; transform-origin: center; }
#stage #placeholder { position: absolute; inset: 0; height: 100%; filter: blur(8px); }
#stage #slide-full { container-type: size; }
#stage #placeholder.sized { inset: 0; margin: auto; flex: none; height: auto; width: min(100cqw, calc(100cqh * var(--ar-num))); aspect-ratio: var(--ar); object-fit: fill; }
#stage #slide-full:not(.loading) #placeholder { display: none; }
#stage #full { opacity: 1; }
#stage .loading #full { opacity: 0; }
#top .actions { display: flex; align-items: center; gap: 4px; flex: none; }
#top .actions a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 8px; font-size: 14px; font-weight: 700; color: var(--fg); text-decoration: none; }
#upload-announce { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#status { margin: 0; padding: 8px 16px; border-radius: 999px; background: var(--bg); border: 1px solid var(--line); color: var(--fg); font-variant-numeric: tabular-nums; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#unsent-img { display: block; width: 100%; max-height: 50vh; object-fit: contain; border-radius: var(--radius-control); }
#unsent-reason { margin: var(--space-sm) 0 0; color: var(--fg); }
#unsent-reason.failed { color: var(--danger-text); }
.uploading { position: relative; min-width: 0; }
.uploading button.local { display: block; width: 100%; min-height: 0; padding: 0; margin: 0; border: 0; border-radius: 0; background: none; }
.uploading img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.uploading button.local { background: var(--line); aspect-ratio: 1; }
.uploading .filename { display: none; position: absolute; inset: 0; padding: 8px 36px 8px 8px; box-sizing: border-box; align-items: center; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; overflow: hidden; text-align: left; }
.uploading.no-preview img { display: none; }
.uploading.no-preview .filename { display: flex; }
.uploading .cloud { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border-radius: 50%; background: rgba(0, 0, 0, 0.6); pointer-events: none; }
.uploading .cloud svg { display: block; width: 28px; height: 28px; fill: none; stroke: var(--print-white); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.uploading .cloud .ring { transform: rotate(-90deg); transform-origin: 14px 14px; stroke: var(--flash-yellow); stroke-width: 2; }
.uploading .cloud .slash { display: none; }
.uploading[data-state="failed"] .cloud { background: var(--void-red); }
.uploading[data-state="failed"] .cloud .slash { display: block; }
.uploading[data-state="failed"] .cloud .ring { display: none; }
#status button { width: auto; min-height: 0; margin: 0; padding: 0; background: none; border: 0; color: inherit; font: inherit; text-decoration: underline; }
figure.revealing { animation: reveal-in 400ms ease-out backwards; animation-delay: var(--reveal-delay, 0ms); }
@keyframes reveal-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { figure.revealing { animation: none; } }
dialog.sheet.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { dialog.sheet.springing { transition: none; } }
#skip-link { position: absolute; left: -9999px; top: 0; }
#skip-link:focus-visible { left: var(--space-sm); top: var(--space-sm); z-index: 100; padding: 0 var(--space-md); background: var(--bg); color: var(--fg); border-radius: 999px; outline: 2px solid var(--fg); outline-offset: 2px; }
#days-left.soon { display: inline; width: auto; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--safelight-ink); font: inherit; text-decoration: underline; }
#download-sheet a.button { display: flex; align-items: center; justify-content: center; min-height: 48px; margin-top: var(--space-md); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); text-decoration: none; font-weight: 700; }
#download-sheet .hint + .hint { margin-top: var(--space-sm); }
body.event #top h1.long { font-size: 15px; }
body.event #top.compact h1 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; line-clamp: 1; overflow: hidden; }
body.event .tab, body.event #top .actions { user-select: none; -webkit-user-select: none; }
body.event #top .actions { position: fixed; left: 0; right: 0; bottom: calc(var(--space-md) + env(safe-area-inset-bottom)); height: 72px; display: flex; align-items: center; padding: 0 var(--space-md); pointer-events: none; }
body.event.selecting #top .actions { display: none; }
body.event #top .actions > * { pointer-events: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; width: auto; min-width: 72px; min-height: 72px; margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--fg); text-decoration: none; font: 700 0.75rem/1 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
body.event #top .actions > [hidden] { display: none; }
body.event #top .actions > :focus-visible { outline-color: var(--fg); }
body.event #top #download-all { margin-left: auto; }
body.event .action-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--radius-pill); border: 1px solid var(--line); }
body.event .action-icon svg { width: 20px; height: 20px; }
body.event #me-initial { border-color: transparent; background: var(--wrapper-cobalt); color: var(--print-white); font: 800 1.125rem/1 var(--font-wrapper); }
body.event #me:not([aria-label]) #me-initial { border: 1px dashed var(--muted); background: transparent; color: var(--fg); }
body.event #me { position: relative; }
body.event #me-count { position: absolute; top: 2px; right: 6px; min-width: 20px; padding: 2px 6px; border-radius: var(--radius-pill); background: var(--bg); border: 1px solid var(--line); color: var(--muted); font: 700 0.6875rem/1 var(--font-wrapper); letter-spacing: 0; text-align: center; }
body.event #me-count[hidden] { display: none; }
body.event .action-label { max-width: 6rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (min-width: 900px) {
  body.event #top .actions { position: static; order: 6; margin-left: auto; height: auto; padding: 0; gap: var(--space-sm); justify-content: flex-end; pointer-events: auto; }
  body.event #top .actions > * { flex-direction: row; gap: var(--space-sm); min-width: 0; min-height: 44px; padding: 0 var(--space-md) 0 var(--space-sm); border: 1px solid var(--hairline-strong); border-radius: var(--radius-pill); color: var(--fg); font-size: 0.8125rem; }
  body.event #top #download-all { margin-left: 0; }
  body.event #top .actions > :focus-visible { outline-color: var(--fg); }
  body.event #download-all .action-icon { width: auto; height: auto; border: 0; }
  body.event #top #me { order: 1; padding-left: 6px; border-color: transparent; background: var(--wrapper-cobalt-deep); color: var(--print-white); }
  body.event #me-count { position: static; min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; opacity: 0.75; }
  body.event #me-count::before { content: "· "; }
  body.event #me .action-icon { width: 32px; height: 32px; font-size: 1rem; }
  body.event #me #me-initial { background: var(--print-white); color: var(--wrapper-cobalt); }
  body.event #me:not([aria-label]) #me-initial { border-color: var(--print-white); background: transparent; color: var(--print-white); }
  body.event #top.compact .actions { display: none; }
}
body.event #admin-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: var(--space-md); padding: 0 max(var(--space-md), calc((100% - var(--photos)) / 2)); padding-top: env(safe-area-inset-top); background: var(--wrapper-cobalt-deep); color: var(--print-white); font-size: 0.8125rem; }
body.event #admin-bar a { display: inline-flex; align-items: center; min-height: 44px; color: var(--print-white); font-weight: 700; }
body.event #admin-bar span { opacity: 0.85; }
@media (max-width: 479px) { body.event #admin-bar span { display: none; } }
body.event #new-photos:not([hidden]) { display: block; width: auto; margin: var(--space-sm) auto; }
body.event #top.compact { padding-bottom: var(--space-sm); border-bottom-color: var(--hairline); }
body.event #top.compact h1 { -webkit-line-clamp: 1; line-clamp: 1; font-size: 15px; }
body.event #top.compact #dateline { display: none; }
body.event > :is(#toolbar, #chips, #digest, #empty, #highlights-note) { margin-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); width: auto; }
body.event #toolbar #tabs[hidden] { display: none; }
body.event #filter-btn { width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center; background: transparent; color: var(--muted); border: 0; }
body.event #filter-btn svg { width: 22px; height: 22px; }
body.event #filter-btn[hidden], .needs-photos[hidden] { display: none; }
#chips { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
#chips:has(.chip) { padding-top: var(--space-sm); }
body.event .chip { width: auto; min-height: 36px; margin: 0; padding: 0 14px; border: 1px solid var(--hairline); border-radius: var(--radius-pill); background: var(--surface-2); color: var(--fg); font: 500 13px/1.2 var(--font); }
dialog.sheet label.choice { display: flex; align-items: center; gap: var(--space-sm); min-height: 48px; margin: 0; }
dialog.sheet .choice-count { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
dialog.sheet #album-tools button { width: 100%; min-height: 48px; margin: var(--space-sm) 0 0; font-size: inherit; }
dialog.sheet #album-tools { display: flex; flex-direction: column; }
#album-pick-list { list-style: none; margin: 0; padding: 0; }
#album-pick-list button { text-align: left; }
#album-pick-list button[aria-pressed="true"] { border-color: var(--wrapper-cobalt); font-weight: 700; }
@media (min-width: 600px) { body.event #roll { grid-template-columns: repeat(4, 1fr); } }
@media (min-width: 900px) { body.event #roll { grid-template-columns: repeat(5, 1fr); } }
@media (min-width: 1200px) { body.event #roll { grid-template-columns: repeat(6, 1fr); } }
.welcome { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: var(--space-sm); min-width: 0; margin: 0; padding: 22px 20px 20px 22px; color: var(--fg); overflow-wrap: anywhere; }
.welcome.filtered { display: none; }
.welcome p { grid-area: 1 / 1 / 2 / -1; margin: 0 0 2px; max-width: 32ch; font: 500 22px/1.24 var(--font); letter-spacing: -0.026em; text-wrap: balance; text-indent: -0.42em; }
.welcome p::before { content: "“"; } .welcome p::after { content: "”"; }
.welcome h2 { margin: 0; color: var(--muted); font: 550 13px/1.2 var(--font); }
.welcome button { width: auto; min-height: 44px; margin: 0 -12px 0 0; padding: 0 12px; border: 0; background: transparent; color: var(--muted); font: 550 14px/1.2 var(--font); }
.welcome button:hover { background: var(--surface-2); color: var(--fg); }
.welcome.one-line { grid-template-columns: minmax(0, 1fr) auto auto auto; padding-block: 0; margin-bottom: -2px; }
.welcome.one-line p { grid-area: 1 / 1; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1; line-clamp: 1; overflow: hidden; margin: 0; font-size: 15px; line-height: 16px; letter-spacing: normal; text-indent: 0; cursor: pointer; }
.welcome.one-line p::after { content: none; }
.welcome.one-line h2 { grid-area: 1 / 2; max-width: 9em; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; line-height: 16px; }
/* 44px hit area that reaches up over the cover, so the row stays one 16px line */
.welcome.one-line button { position: relative; min-height: 44px; margin-top: -28px; padding: 28px 8px 0; line-height: 16px; }
.welcome.one-line button:hover { background: transparent; }
#welcome-read { grid-area: 1 / 3; margin-right: 0; }
.welcome.one-line #welcome-dismiss { grid-area: 1 / 4; margin-right: -8px; }
.day-divider { grid-column: 1 / -1; margin: var(--space-md) var(--space-sm) var(--space-xs); color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.day-divider[hidden] { display: none; }
html.welcome-dismissed .welcome { display: none; }
body.event #empty, body.event #empty-mine { position: fixed; left: 0; right: 0; bottom: calc(112px + env(safe-area-inset-bottom)); margin: 0; text-align: center; color: var(--muted); pointer-events: none; }
body.event div#empty { top: 55%; bottom: auto; transform: translateY(-50%); padding: 0 var(--space-lg); }
body.event #empty h2 { margin: 0 0 var(--space-xs); color: var(--fg); font-size: 1.5rem; }
body.event #empty p { margin: 0; }
body.event #empty button { pointer-events: auto; }
body.event #roll:has(.uploading) ~ #empty { display: none; }
body.event #roll:has(.uploading) ~ #empty-mine { display: none; }
body.event #empty.to-shutter::after, body.event #empty-mine::after { content: "↓"; display: block; font-size: 1.5rem; line-height: 1; margin-top: var(--space-xs); }
body.event #empty[hidden], body.event #empty-mine[hidden] { display: none; }
@media (min-width: 900px) { body.event #bar { left: auto; right: max(var(--space-lg), calc(50% - var(--photos) / 2 + var(--space-lg))); bottom: calc(var(--space-lg) + env(safe-area-inset-bottom)); display: block; padding: 0; background: transparent; border-top: 0; } }
body.event #add:active { transform: scale(0.94); filter: brightness(0.85); }
body.event #camera { grid-column: 3; grid-row: 1; justify-self: start; display: grid; place-items: center; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--radius-pill); background: transparent; color: var(--fg); transition: transform 0.1s, filter 0.1s; }
body.event #camera svg { width: 20px; height: 20px; }
body.event #camera:active { transform: scale(0.94); filter: brightness(0.85); }
@media (prefers-reduced-motion: reduce) { body.event #camera { transition: none; } body.event #camera:active { transform: none; } }
@media (min-width: 900px) { body.event #camera { display: none; } }
@media (max-width: 379px) { body.event #top .actions { padding: 0 var(--space-sm); } body.event #download-all .action-label { max-width: 5rem; } }
@media (max-width: 359px) {
  body.event #top #download-all { min-width: 44px; }
  body.event #download-all .action-label { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
body.event #progress { position: absolute; left: var(--space-md); right: var(--space-md); bottom: 100%; display: flex; flex-direction: column; align-items: center; gap: var(--space-sm); padding-bottom: var(--space-sm); pointer-events: none; }
@media (min-width: 900px) { body.event #progress { left: auto; right: 0; align-items: flex-end; width: max-content; max-width: calc(100vw - 48px); } }
body.event #progress > * { pointer-events: auto; }
#flash { position: fixed; inset: 0; z-index: 4; background: var(--print-white); opacity: 0; pointer-events: none; }
#flash.on { opacity: 0.4; }
#shutter-hint { display: none; position: absolute; bottom: calc(100% + var(--space-sm)); left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); margin: 0; padding: var(--space-sm) var(--space-md); border-radius: var(--radius-pill); background: var(--print-white); color: var(--ink); font-size: 14px; font-weight: 600; text-align: center; pointer-events: none; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
#shutter-hint.shown { display: block; }
@media (min-width: 900px) { body.event #shutter-hint { left: auto; right: 0; transform: none; } }
@media (prefers-reduced-motion: reduce) { body.event #add { transition: none; } body.event #add:active { transform: none; } }
#digest { display: block; margin: 16px 0; padding: 12px 16px; }
#digest label { margin: 0 0 4px; }
#digest .row { display: flex; gap: 8px; align-items: center; }
#digest input { flex: 1; min-width: 0; max-width: none; margin: 0; }
#digest button { flex: none; width: auto; margin: 0; }
#digest p { margin: 4px 0 0; }
figure > button.like, figure > button.star { display: none; }
button.like { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; font-weight: 400; }
button.like svg { width: 16px; height: 16px; }
button.like[aria-pressed="true"] { color: var(--fg); }
button.like[aria-pressed="true"] svg { fill: currentColor; animation: like-pop 200ms ease-out; }
@keyframes like-pop { 50% { transform: scale(1.35); } }
@media (prefers-reduced-motion: reduce) { button.like[aria-pressed="true"] svg { animation: none; } }
button.star { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; margin: 0; padding: 2px 8px; border: 0; background: none; color: var(--muted); }
button.star svg { width: 16px; height: 16px; }
button.star[aria-pressed="true"] { color: var(--fg); }
button.star[aria-pressed="true"] svg { fill: currentColor; }
#viewer .pill.star { color: var(--print-white); }
#highlight-note { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); margin: 0; padding: 8px 16px; border-radius: var(--radius-pill); background: var(--print-white); color: var(--ink); font-size: 14px; text-align: center; opacity: 0; pointer-events: none; transition: opacity 0.15s; z-index: 5; }
#highlight-note.show { opacity: 1; }
#viewer .pill[aria-pressed="true"] svg { fill: currentColor; }
#likers { margin: 0; padding: 0; list-style: none; font-size: 1rem; }
#likers li { padding: var(--space-sm) 0; }
#like-full .n { padding: 12px 4px; margin: -12px -4px; }
#viewer .pill.like { width: auto; min-width: 44px; padding: 0 12px; gap: var(--space-xs); color: var(--print-white); font-size: 14px; font-variant-numeric: tabular-nums; }
#comments-panel { position: fixed; inset: auto 0 0 0; z-index: 5; display: none; flex-direction: column; max-height: 70vh; max-height: 70dvh; padding: var(--space-md) 0 env(safe-area-inset-bottom); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised); box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.5); }
#comments-panel.open { display: flex; animation: sheet-up 220ms ease-out; touch-action: none; }
#comments-panel.springing { transition: transform 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { #comments-panel.springing { transition: none; } }
#comments-panel #comments { touch-action: pan-y; }
#comments-scrim { position: fixed; inset: 0; z-index: 4; background: rgba(0, 0, 0, 0.6); }
#comments-scrim[hidden] { display: none; }
#comments-panel .panel-head { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--space-md) var(--space-sm); }
#comments-panel h2 { margin: 0; font-size: 1.0625rem; font-weight: 600; }
#comments-panel .panel-head button { width: 44px; min-height: 44px; margin: 0; padding: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
#comments { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-md); font-size: 14px; overflow-wrap: anywhere; }
#comments-btn-count { margin-left: 4px; font-size: 14px; font-variant-numeric: tabular-nums; }
#viewer #comments-btn { width: auto; min-width: 44px; padding: 0 12px; }
@media (min-width: 900px) {
  #viewer > div.col { flex-direction: row; }
}
@media (min-width: 900px) {
  #comments-panel, #comments-panel.open { position: static; display: flex; flex: none; width: 22rem; max-height: none; border-radius: 0; box-shadow: none; animation: none; border-left: 1px solid var(--line); padding-top: calc(12px + env(safe-area-inset-top)); }
  #comments-scrim { display: none; }
  #comments-panel .panel-head button, #comments-btn { display: none !important; }
}
#comments .comment { display: grid; grid-template-columns: 32px 1fr auto; column-gap: var(--space-sm); align-items: start; padding: var(--space-sm) 0; }
#comments .avatar { grid-row: 1 / span 2; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: var(--body-raised); border: 1px solid var(--line-dark); color: var(--muted-dark); font-size: 0.8125rem; font-weight: 700; }
#comments p { grid-column: 2; grid-row: 1 / span 2; margin: 0; font-size: 1rem; line-height: 1.5; }
#comments .by { display: block; font-size: 1.0625rem; font-weight: 600; line-height: 1.3; }
#comments time { grid-column: 3; grid-row: 1; color: var(--muted-dark); font-size: 0.8125rem; line-height: 1.6; }
#comments button { grid-column: 2 / span 2; justify-self: start; width: auto; min-height: 44px; margin: 4px 0 0; padding: 0 10px; font-size: 12px; background: transparent; color: var(--muted-dark); border-color: var(--muted-dark); }
#viewer .who-box { flex: 1; min-width: 0; display: flex; flex-direction: column; }
#viewer #when { color: var(--muted-dark); font-size: 0.8125rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer #position { display: none; color: var(--muted-dark); font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
#viewer .pill .label { display: none; font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
#viewer .pill .n { order: 1; }
@media (min-width: 900px) {
  #viewer #position { display: block; }
  #viewer .pill:has(.label) { width: auto; padding: 0 16px; gap: var(--space-sm); }
  #viewer .pill .label { display: inline; order: 2; }
}
#comment-form { display: flex; gap: 8px; padding: var(--space-sm) var(--space-md); }
#comment-form input { flex: 1; min-width: 0; min-height: 44px; margin: 0; background: var(--body-raised); color: var(--print-white); border: 1px solid var(--muted-dark); }
#comment-form input::placeholder { color: var(--muted-dark); }
#comment-form #comment-chars { flex: none; align-self: center; font-size: 13px; color: var(--muted-dark); }
#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
#viewer a.pill { text-decoration: none; }
#viewer #delete { color: var(--void-red); border-color: var(--void-red); }
#selectbar { position: fixed; left: 0; right: 0; bottom: 0; margin: 0 auto; max-width: var(--column); z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: normal; white-space: nowrap; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--line); }
#selectbar[hidden] { display: none; }
#selectbar span { flex-basis: 100%; text-align: center; font-weight: 700; font-size: 14px; }
#selectbar button { width: auto; min-height: 44px; margin: 0; padding: 8px 16px; }
#selectbar button.icon { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; }
#selectbar button.icon svg { width: 22px; height: 22px; }
#selectbar button.busy::after { content: ""; display: inline-block; width: 14px; height: 14px; margin-left: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 700ms linear infinite; }
@media (prefers-reduced-motion: reduce) { #selectbar button.busy::after { animation-duration: 2s; } }
body.selecting figure button.like, body.selecting figure button.star { display: none; }
#viewer { max-width: 100vw; max-height: 100vh; max-height: 100dvh; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; color: var(--print-white); }
#viewer .col { position: relative; display: flex; flex-direction: column; height: 100%; }
#viewer .step { display: flex; align-items: center; justify-content: center; position: absolute; top: 50%; z-index: 1; width: 48px; height: 48px; margin: -24px 0 0; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: var(--counter-black); color: var(--print-white); transition: opacity 180ms ease-out; }
#viewer .step[hidden], #viewer.bar-away .step { display: none; }
@media (pointer: coarse) {
  #viewer .step { width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); border: 0; opacity: 0; }
}
#prev { left: 4px; }
#next { right: 4px; }
#viewer-bar { position: absolute; left: 0; right: 0; bottom: 0; background: var(--counter-black); transition: opacity 180ms ease-out; }
#viewer-bar.away { opacity: 0; visibility: hidden; transition: opacity 180ms ease-out, visibility 0s 180ms; }
@media (min-width: 900px) {
  #viewer-bar { right: 22rem; }
  #viewer #next { right: calc(22rem + 4px); }
}
@media (prefers-reduced-motion: reduce) { #viewer-bar { transition: none; } }
#viewer .round { position: absolute; top: calc(12px + env(safe-area-inset-top)); left: 12px; z-index: 1; width: 44px; height: 44px; padding: 0; margin: 0; border-radius: 50%; border: 0; background: rgba(0, 0, 0, 0.6); color: var(--print-white); display: flex; align-items: center; justify-content: center; }
#viewer .info { overflow-wrap: normal; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); }
#viewer #who { flex: 1; font-weight: 700; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#viewer .actions { flex: none; display: flex; gap: 4px; align-items: center; }
@media (max-width: 899px) {
  #viewer .info { flex-wrap: wrap; }
  #viewer .who-box { flex-basis: 100%; }
  #viewer .actions { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-end; }
}
#viewer .pill { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--print-white); }
#viewer .pill.busy { opacity: 0.5; cursor: progress; }
#viewer .pill:active { background: var(--line); }
#viewer { background: color-mix(in srgb, var(--counter-black) calc(var(--fade, 1) * 100%), transparent); }
#viewer::backdrop { background: transparent; }
#flyer { position: fixed; margin: 0; padding: 0; max-width: none; object-fit: cover; transform-origin: center; pointer-events: none; }
#viewer.flying #slide-full { opacity: 0; }
@media (min-width: 600px) and (max-width: 899px) {
  #comments-panel { inset: 0; margin: auto; height: fit-content; width: calc(100% - 2 * var(--space-md)); max-width: 28rem; padding-bottom: var(--space-md); border-radius: var(--radius-sheet); animation: none; }
}
`;
