const STACKED = ".pack-fan[data-scripted]:not(.open)";

export const FAN_CSS = `
.pack-fan { container-type: inline-size; position: relative; width: 100%; max-width: 720px; margin-inline: auto; aspect-ratio: 1.75; }
.pack-fan button.event-card { --from: calc(var(--i) - (var(--n) - 1) / 2); --edge: calc(var(--from) / ((var(--n) - 1) / 2)); --at: translate(calc(var(--from) * min(var(--step, 17.4cqw), 72cqw / (var(--n) - 1))), calc(var(--edge) * var(--edge) * 5cqw)) rotate(calc(var(--edge) * min(10, 2 * var(--n)) * 1deg)); position: absolute; left: 50%; top: 16%; display: block; box-sizing: border-box; width: 25cqw; min-height: 0; margin: 0 0 0 -12.5cqw; padding: 0; border: 0; border-radius: var(--radius-control); overflow: hidden; background: var(--raised); color: var(--fg); box-shadow: 0 0 0 1px var(--hairline), 0 1.6cqw 4cqw rgb(0 0 0 / 0.18); opacity: 1; text-align: left; cursor: pointer; transform: var(--at); transition: transform 620ms cubic-bezier(0.34, 1.2, 0.5, 1); touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.pack-fan button.event-card[hidden] { display: none; }
.pack-fan button.event-card:disabled { cursor: default; }
.pack-fan button.event-card[aria-pressed="true"] { transform: var(--at) translateY(-5cqw); }
.pack-fan button.event-card:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
@media (hover: hover) { .pack-fan button.event-card[aria-pressed="false"]:enabled:hover { transform: var(--at) translateY(-2cqw); } }
${STACKED} button.event-card { transform: none; }
@starting-style { .pack-fan button.event-card { transform: var(--at) translateY(-30cqw); } }
.event-card img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; filter: grayscale(1) contrast(0.7) brightness(1.15); opacity: 0.4; transition: opacity 500ms; }
.event-card[aria-pressed="true"] img { filter: none; opacity: 1; }
.event-card span { display: block; box-sizing: border-box; min-height: 11cqw; padding: 1.8cqw; font: 600 max(11px, 2.4cqw)/1.25 var(--font); white-space: normal; }
.event-card small { display: block; color: var(--muted); font: 400 max(11px, 2.3cqw)/1.35 var(--font); }
.landing .pack-fan .left-count { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; color: var(--muted); font: 400 16px/1.4 var(--font); text-align: center; }
.pack-fan .left-count b { color: var(--fg); font: 500 16px/1.4 var(--mono); }
@container (max-width: 400px) { .pack-fan button.event-card { --step: 18cqw; width: 23cqw; margin-left: -11.5cqw; } .pack-fan .event-card span { padding-inline: 1.2cqw 0; } }
@media (prefers-reduced-motion: reduce) { .pack-fan button.event-card { transition: none; } }
`;
