import { PACK_PICKER_CSS } from "./pack-picker-styles";

export const PACKS_CSS = `
.packs { max-width: 40rem; }
.packs section.card { padding: 20px; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); margin: 0 0 var(--space-md); }
.packs h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); text-wrap: balance; }
.packs p { margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; overflow-wrap: anywhere; }
.packs #pack-left { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-md) 12px; margin: 0; padding: 0; list-style: none; color: var(--faint); font: 400 14px/1.4 var(--font); }
.packs #pack-left li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; row-gap: 0; }
.packs #pack-left b { grid-row: span 2; text-align: right; color: var(--fg); font: 500 30px/1.1 var(--mono); font-variant-numeric: tabular-nums; }
.packs .small { margin: var(--space-md) 0 0; color: var(--faint); font-size: 13px; }
.packs form { margin: 0; }
.packs .refund { margin-top: var(--space-md); padding-top: var(--space-md); border-top: 1px solid var(--hairline); }
.packs .refund .small { margin: 0 0 var(--space-sm); }
.packs .refund-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-sm) 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 15px/1.4 var(--font); }
.packs .refund-row small { display: block; color: var(--faint); font-size: 13px; }
.packs button[type="submit"] { width: 100%; min-height: 52px; margin: 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
.packs .refund-row button[type="submit"] { flex: none; width: auto; min-height: 44px; font: 600 15px/1.2 var(--font); }
${PACK_PICKER_CSS}`;
