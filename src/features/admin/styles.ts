export const SITES_CSS = `
.who { margin: 0 0 var(--space-lg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--faint); font: 400 13px/1.5 var(--font); }
.sites { display: flex; flex-direction: column; gap: 8px; margin: 0 0 var(--space-xl); padding: 0; list-style: none; }
body.host .site-row { display: flex; align-items: center; gap: var(--space-md); min-height: 64px; padding: 12px var(--space-md); border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); color: var(--fg); text-decoration: none; }
.site-row .text { flex: 1; min-width: 0; }
.site-row strong { display: block; font: 600 15px/1.3 var(--font); overflow-wrap: anywhere; }
.site-row small { display: block; margin-top: 2px; color: var(--faint); font: 400 13px/1.45 var(--font); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.site-row:active { background: var(--line); }
@media (hover: hover) { .site-row:hover { background: color-mix(in srgb, var(--fg) 3%, var(--raised)); } }
.site-row:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;

export const ADMIN_CSS = `
.swatches { flex: none; display: flex; overflow: hidden; width: 48px; height: 48px; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--hairline-strong); }
.swatches i { flex: 1; }
.admin .card { margin: 0; padding: 20px; border: 0; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.admin .card h2 { margin: 0 0 var(--space-sm); }
.admin .hint { margin: var(--space-sm) 0 0; color: var(--faint); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
.admin .field-error { margin: var(--space-sm) 0 0; color: var(--danger-text); font: 400 13px/1.5 var(--font); }
.admin input[aria-invalid="true"] { border-color: var(--danger-text); }
.admin label { margin: var(--space-md) 0 0; }
.admin form button { width: auto; margin: var(--space-md) 0 0; }
`;

export const SITE_CSS = `
.admin .facts { overflow-wrap: anywhere; margin: 0 0 var(--space-lg); color: var(--muted); font: 400 15px/1.5 var(--font); font-variant-numeric: tabular-nums; }
.admin .cards { display: grid; gap: var(--space-md); }
.admin .rows { margin: 0; padding: 0; list-style: none; }
.admin .rows > li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm); min-height: 56px; padding: var(--space-sm) 0; border-bottom: 1px solid var(--hairline); }
.admin .rows > li:last-child { border-bottom: 0; }
.admin .rows .text { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; color: var(--fg); font: 600 15px/1.4 var(--font); }
.admin .rows small { display: block; color: var(--faint); font: 400 13px/1.5 var(--font); font-variant-numeric: tabular-nums; }
.admin .rows form { margin: 0; }
.admin .rows form button { min-height: 44px; margin: 0; padding: 0 14px; font-size: 14px; }
.admin .tag { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: 3px; background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono); }
.admin details { margin-top: var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font); }
.admin summary { display: flex; align-items: center; min-height: 44px; color: var(--fg); font: 600 14px/1.3 var(--font); cursor: pointer; }
.admin summary::before { content: "+"; width: 20px; font: 500 15px/1 var(--mono); }
.admin details[open] summary::before { content: "−"; }
.admin summary:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.admin details ol { margin: 0; padding-left: 20px; }
.admin details li { margin: 0 0 var(--space-sm); }
.admin code { font: 500 13px/1.5 var(--mono); color: var(--fg); overflow-wrap: anywhere; }
.admin h3 { margin: var(--space-lg) 0 0; color: var(--fg); font: 600 15px/1.3 var(--font); }
.admin .look { display: grid; gap: var(--space-lg); }
.admin .look-fields { min-width: 0; }
.admin .look-fields > :first-child, .admin .look-fields > label:first-of-type { margin-top: 0; }
.admin .colours { display: grid; gap: 0 var(--space-md); grid-template-columns: 1fr 1fr; }
.admin .colours fieldset, .admin fieldset.choice { min-width: 0; margin: 0; padding: 0; border: 0; }
.admin .colours { margin-top: 12px; }
.admin .colours legend { padding: 0; color: var(--muted); font: 600 13px/1.25 var(--font); }
.admin .colour { margin-top: 12px; }
.admin .colour label { margin: 0 0 4px; color: var(--muted); font: 400 13px/1.25 var(--font); }
.admin .colour span { display: flex; gap: 4px; }
.admin .colour input { min-width: 0; height: 44px; min-height: 44px; margin: 0; }
.admin .colour input[type="color"] { flex: none; width: 44px; padding: 4px; cursor: pointer; }
.admin .colour input:not([type="color"]) { flex: 1; padding: 0 10px; font: 500 16px/1 var(--mono); }
.admin fieldset.choice { margin-top: var(--space-lg); }
.admin fieldset.choice legend { padding: 0; margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); }
.admin .choice div { display: flex; width: fit-content; max-width: 100%; padding: 3px; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); }
.admin .choice label { position: relative; display: grid; place-items: center; min-height: 44px; margin: 0; padding: 0 14px; border-radius: var(--radius-pill); color: var(--muted); font: 600 13px/1.25 var(--font); text-align: center; cursor: pointer; }
.admin .choice label:has(:checked) { background: var(--surface-3); box-shadow: var(--shadow-key); color: var(--fg); }
.admin .choice label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; }
.admin .choice input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.admin .file { display: grid; grid-template-columns: 72px 1fr; gap: 0 var(--space-md); align-items: start; padding: var(--space-md) 0; border-bottom: 1px solid var(--hairline); }
.admin .file:last-of-type { border-bottom: 0; }
.admin .file > img, .admin .file > .no-file { width: 72px; height: 72px; border-radius: 3px; background: var(--surface-2); object-fit: contain; }
.admin .file > .no-file { display: grid; place-items: center; color: var(--faint); font: 400 12px/1.45 var(--font); text-align: center; }
.admin .file label { margin: 0; }
.admin .file > div > label:first-child { color: var(--fg); font: 600 15px/1.3 var(--font); }
.admin .file .hint { margin-top: 2px; }
.admin .file input[type="file"] { min-width: 0; max-width: 100%; margin: 4px 0 0; color: var(--muted); font: 400 14px/1.4 var(--font); }
.admin .file .remove { display: flex; align-items: center; gap: var(--space-sm); min-height: 44px; color: var(--muted); font: 400 14px/1.4 var(--font); }
.admin .file .remove input { width: 20px; height: 20px; min-height: 0; margin: 0; }
.admin form:not(:has([name="header"][value="image"]:checked)) .file[data-field="headerImage"] { display: none; }
.admin .theme-errors { grid-column: 1 / -1; max-height: 7.5rem; margin: 0; overflow: auto; padding-left: 20px; color: var(--danger-text); font: 400 14px/1.5 var(--font); overflow-wrap: anywhere; }
.admin .theme-errors:empty { display: none; }
.admin .publish { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-md); }
.admin .publish .hint { flex: 1 1 12rem; margin-top: var(--space-md); }
.admin .mocks { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-md); align-items: start; }
.admin .mock { min-width: 0; margin: 0; }
.admin .mock figcaption { margin-top: var(--space-sm); color: var(--faint); font: 400 13px/1.5 var(--font); text-align: center; }
.mock .screen { position: relative; overflow: hidden; border-radius: 20px; background: var(--bg); color: var(--fg); box-shadow: 0 0 0 1px var(--hairline-strong); font-family: var(--mock-body); }
.mock .top { padding: 14px 12px; border-top: 4px solid var(--theme-brand); background-position: center; background-size: cover; }
.mock .top img { display: block; max-width: 96px; max-height: 28px; margin: 0 0 8px; }
.mock .top img[hidden] { display: none; }
.mock .top strong { display: block; font: 600 17px/1.25 var(--mock-heading); }
.mock .top small, .mock .form small { display: block; color: var(--muted); font: 400 12px/1.45 var(--mock-body); }
.mock:not([data-header="rule"]) .top { background-color: var(--theme-brand); color: var(--theme-on-brand); }
.mock:not([data-header="rule"]) .top small { color: var(--theme-on-brand); }
.mock .tabs { display: flex; gap: 2px; margin: 10px 12px; padding: 3px; border-radius: 999px; background: var(--surface-2); font: 600 12px/1 var(--mock-body); }
.mock .tabs span { flex: 1; padding: 8px 4px; border-radius: 999px; color: var(--muted); text-align: center; white-space: nowrap; }
.mock .tabs span:first-child { background: var(--surface-3); color: var(--fg); }
.mock .photos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
.mock .photos i { aspect-ratio: 1; background: var(--surface-3); }
.mock .photos i:nth-child(even) { background: var(--surface-2); }
.mock .form { padding: 16px 12px; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--raised); box-shadow: 0 0 0 1px var(--hairline); }
.mock .form strong { display: block; font: 600 15px/1.3 var(--mock-heading); }
.mock .form b { display: block; margin-top: 10px; padding: 10px 12px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); font: 400 14px/1.3 var(--mock-body); }
.mock .form em { display: block; margin-top: 8px; padding: 11px 12px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 14px/1.2 var(--mock-body); text-align: center; }
@media (max-width: 899px) {
  .admin .mocks { order: -1; }
  .admin .mock figcaption, .mock .photos, .mock .form :is(strong, small, b) { display: none; }
  .mock .form { padding-block: 4px 12px; }
}
@media (max-width: 899px) and (min-height: 560px) {
  .admin .mocks { position: sticky; top: 0; z-index: 1; padding: var(--space-sm) 0; background: var(--raised); }
  .admin .look-fields :is(input, button) { scroll-margin-top: 18rem; }
}
@media (max-width: 399px) {
  .admin .colours { grid-template-columns: 1fr; gap: var(--space-lg); }
  .mock .tabs { display: none; }
}
@media (min-width: 900px) {
  body.host.admin { --pad: max(var(--space-md), calc((100% - 75rem) / 2)); }
  .admin .cards { grid-template-columns: 1fr 1fr; align-items: start; }
  .admin .cards > .wide { grid-column: 1 / -1; }
  .admin .look { grid-template-columns: minmax(0, 1fr) minmax(0, 30rem); gap: var(--space-xl); }
  .admin .mocks { grid-column: 2; grid-row: 1; position: sticky; top: var(--space-md); }
  .admin .look-fields { grid-column: 1; grid-row: 1; }
}
@media (forced-colors: active) { .admin .choice label:has(:checked) { outline: 2px solid Highlight; } .admin .card { border: 1px solid; } }
`;
