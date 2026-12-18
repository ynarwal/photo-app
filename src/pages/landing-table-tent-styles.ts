export const TABLE_TENT_CSS = `
.landing .print h2 { font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display); letter-spacing: normal; }
.landing .print .stage { display: grid; place-items: normal; gap: var(--space-lg); margin: 48px calc(-1 * var(--pad)) 0; padding: 32px 16px 40px; border-radius: 0; background: var(--surface-2); box-shadow: var(--shadow-recess); }
.landing .tent-field { margin: 0; color: var(--muted); font: 600 13px/1.25 var(--font); }
.landing .tent-field[hidden] { display: none; }
.landing .tent-field input { max-width: none; margin: 8px 0 0; font-size: 18px; }
.landing .tent-stand { container-type: inline-size; perspective: 1400px; padding: 12px 0; }
.landing .tent { position: relative; display: flex; align-items: center; gap: 16px; min-height: 35.35cqw; padding: 22px 16px 16px; background: #ffffff; color: #1b1b1b; box-shadow: var(--shadow-2); font-family: var(--font); transform: rotateX(9deg); transform-origin: bottom; }
.landing .tent::before { content: ""; position: absolute; top: 0; left: 33%; width: 34%; height: 1.2cqw; min-height: 5px; background: var(--wrapper-cobalt); }
.landing .tent-qr { flex: none; width: 104px; line-height: 0; }
.landing .tent-qr svg { width: 100%; height: auto; shape-rendering: crispEdges; }
.landing .tent-text { flex: 1; min-width: 0; }
.landing .tent h3 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin: 0; color: #1b1b1b; font: 300 30px/1.04 var(--font-display); letter-spacing: normal; overflow-wrap: anywhere; text-wrap: balance; }
.landing .tent h3.long { font-size: 24px; }
.landing .tent p { margin: 4px 0 0; font-size: 12px; line-height: 1.4; }
.landing .tent .tent-when { color: #666666; }
.landing .tent .tent-how { font-weight: 600; }
.landing .tent .tent-url { font: 500 11px/1.3 var(--mono); overflow-wrap: anywhere; }
.landing .tent .tent-url span { display: block; color: #666666; font: 400 11px/1.4 var(--font); }
.landing .print a.cta { gap: 10px; min-height: 52px; padding: 0 22px; border: 1px solid var(--accent); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); transition: none; }
.landing .print a.cta svg { width: 20px; height: 20px; }
@media (prefers-color-scheme: light) { .landing .print a.cta svg { color: var(--gold); } }
.landing .print a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); border-color: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.landing .print a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.landing .tent-news { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (min-width: 720px) {
  .landing .print .stage { grid-template-columns: minmax(0, 26rem) auto 1fr; align-items: end; gap: 32px var(--space-md); margin-inline: 0; padding: 40px 48px 56px; border-radius: 8px; }
  .landing .tent-stand { grid-area: 2 / 1 / 3 / -1; width: 100%; max-width: 960px; }
  .landing .tent { gap: 4cqw; min-height: 35.35cqw; padding: 3.5cqw 6cqw; }
  .landing .tent-qr { width: 26cqw; }
  .landing .tent h3 { font-size: 4.4cqw; }
  .landing .tent h3.long { font-size: 3.6cqw; }
  .landing .tent p { margin: 0.5cqw 0 0; font-size: max(12px, 2.4cqw); }
  .landing .tent .tent-url, .landing .tent .tent-url span { font-size: max(11px, 1.8cqw); }
  .landing .tent-create { grid-area: 1 / 2; }
  .landing .tent-field[hidden] ~ .tent-create { grid-column: 1; justify-self: start; }
}
@media (min-width: 900px) {
  .landing .print .split > h2 { grid-column: 1 / span 8; }
  .landing .print .split > p { grid-column: 1 / -1; grid-row: 2; max-width: 60ch; margin-top: var(--space-md); }
  .landing .print .stage { grid-row: 3; }
}
`;
