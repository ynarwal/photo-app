const BAR = ":is(.landing, .info) .brand";

export const SITE_MENU_CSS = `
${BAR} { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); height: 60px; }
${BAR} nav { display: flex; gap: var(--space-sm); }
${BAR} a:not(.wordmark) { display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: var(--radius-control); color: var(--muted); font: 550 15px/1 var(--font); letter-spacing: -0.011em; text-decoration: none; white-space: nowrap; transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease); }
${BAR} a:last-child { margin-right: -14px; }
${BAR} a[aria-current]:not(.wordmark) { color: var(--fg); }
@media (hover: hover) { ${BAR} a:not(.wordmark):hover { background: var(--surface-2); color: var(--fg); } }
${BAR} a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
${BAR} button.menu-open { display: none; flex: none; overflow-wrap: normal; width: auto; margin: 0 -14px 0 0; padding: 0 14px; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--fg); font: 550 15px/1 var(--font); }
${BAR} button.menu-open:active { background: color-mix(in srgb, var(--fg) 10%, transparent); }
@media (hover: hover) { ${BAR} button.menu-open:hover { background: var(--surface-2); } }
#site-menu a { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; min-height: 64px; margin-inline: -12px; padding-inline: 12px; border-bottom: 1px solid var(--hairline); color: var(--fg); font: 600 17px/1.3 var(--font); text-decoration: none; }
#site-menu a[aria-current] span { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
#site-menu a small { display: inline-block; color: var(--muted); font: 400 14px/1.4 var(--font); }
#site-menu a:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; border-radius: var(--radius-button); }
#site-menu > button { margin-top: var(--space-md); }
@media (max-width: 899px) { ${BAR} nav { display: none; } ${BAR} button.menu-open { display: block; } }
`;
