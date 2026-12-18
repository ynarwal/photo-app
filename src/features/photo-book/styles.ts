export const BOOK_CSS = `
body.book { max-width: none; margin: 0; padding: 0; background: var(--bg); }
.book nav { position: sticky; top: 0; z-index: 2; padding: env(safe-area-inset-top) var(--space-md) 0; border-top: 4px solid var(--wrapper-fill, var(--wrapper-cobalt)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
.book nav a { display: inline-flex; align-items: center; gap: 4px; min-height: 48px; color: var(--fg); font: 600 14px/1.25 var(--font); text-decoration: none; }
.book nav svg { width: 20px; height: 20px; }
.book main { max-width: 64rem; margin: 0 auto; padding: 0 var(--space-md) 96px; box-sizing: border-box; overflow-x: clip; }
.book h1, .book h2 { margin: 0; font-family: var(--font-display); text-wrap: balance; overflow-wrap: break-word; }
.book h1 { font-size: clamp(52px, 9vw, 112px); font-weight: 200; line-height: 0.98; }
.book h2 { font-size: clamp(44px, 6vw, 72px); font-weight: 300; line-height: 1; }
.book h3 { margin: 0 0 var(--space-md); font: 600 20px/1.25 var(--font); text-align: center; }
.book .facts { margin: var(--space-md) 0 0; color: var(--faint); font: 500 13px/1.5 var(--mono); font-variant-numeric: tabular-nums; }
.book .photo { display: block; color: inherit; -webkit-tap-highlight-color: transparent; }
.book .photo:focus-visible { outline: 3px solid var(--fg); outline-offset: 3px; }
.book .photo img { display: block; width: 100%; height: auto; background: var(--surface-2); }
.book .cover { padding: clamp(40px, 10vh, 120px) 0 0; }
.book .cover .photo { margin: clamp(32px, 6vh, 64px) calc(-1 * var(--space-md)) 0; }
.book .cover img { max-height: 84vh; object-fit: cover; }
.book .chapter { margin-top: clamp(96px, 18vh, 200px); }
.book .chapter > header { margin-bottom: clamp(32px, 6vh, 56px); }
.book .page { margin: 0 0 clamp(40px, 8vh, 88px); }
.book figcaption, .book .prints span, .book .everyone span { display: block; margin-top: var(--space-sm); color: var(--muted); font: 400 13px/1.4 var(--font); overflow-wrap: anywhere; }
.book .full img { width: auto; max-width: 100%; max-height: 88vh; margin: 0 auto; }
.book .full figcaption { text-align: center; }
.book .pair .prints { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-sm); align-items: start; }
.book .pair .photo:nth-child(2) { margin-top: 20%; }
.book .feature .prints { display: grid; grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; gap: 4px; aspect-ratio: 3 / 2; }
.book .feature .photo, .book .feature img { min-height: 0; height: 100%; }
.book .feature img { object-fit: cover; }
.book .feature .photo:first-child { grid-row: 1 / 3; }
.book .page:nth-of-type(even).feature .prints { grid-template-columns: 1fr 2fr; }
.book .page:nth-of-type(even).feature .photo:first-child { grid-column: 2; grid-row: 1 / 3; }
.book .strip .prints { display: grid; gap: 8px; width: min(56vw, 220px); margin: 0 auto; padding: 10px 10px 36px; box-sizing: border-box; background: var(--print-white); box-shadow: var(--shadow-2); transform: rotate(-2deg); }
.book .strip img { aspect-ratio: 4 / 3; object-fit: cover; }
.book .strip figcaption { margin-top: var(--space-lg); text-align: center; }
.book .angles .prints { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-lg) var(--space-md); }
.book .angles img { aspect-ratio: 1; object-fit: cover; box-sizing: border-box; border: 5px solid var(--print-white); box-shadow: var(--shadow-1); }
.book .angles .prints > :nth-child(1) { transform: rotate(-1.5deg); }
.book .angles .prints > :nth-child(2) { transform: translateY(14px) rotate(1.2deg); }
.book .angles .prints > :nth-child(3) { transform: rotate(1deg); }
.book .angles .prints > :nth-child(4) { transform: translateY(14px) rotate(-1deg); }
.book .everyone ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: var(--space-md); margin: 0; padding: 0; list-style: none; }
.book .everyone img { aspect-ratio: 1; object-fit: cover; }
.book .everyone span { font-size: 12px; }
.book .end { margin: 96px auto 0; max-width: 34ch; color: var(--faint); font: 400 13px/1.5 var(--font); text-align: center; }
.book .soon { max-width: 34rem; padding: 20vh 0; }
.book .soon h1 { font-size: clamp(44px, 6vw, 72px); }
.book .soon p { margin: var(--space-lg) 0; color: var(--muted); }
@media (min-width: 700px) { .book .cover .photo { margin-inline: 0; } .book .angles .prints:has(> :nth-child(4)) { grid-template-columns: repeat(4, 1fr); } .book .angles .prints:not(:has(> :nth-child(4))) { grid-template-columns: repeat(3, 1fr); } }
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    .book .page, .book .chapter > header, .book .everyone li { animation: book-settle linear both; animation-timeline: view(); animation-range: entry 0% entry 45%; }
  }
}
@keyframes book-settle { from { opacity: 0.1; transform: translateY(32px); } }
@media print { .book nav { display: none; } .book .page { break-inside: avoid; animation: none; } .book .chapter { break-before: page; margin-top: 0; } }
`;
