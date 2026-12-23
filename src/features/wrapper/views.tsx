import { CHEVRON_ICON, PALETTE_ICON } from "../../icons";
import { raw } from "../../core/html";
import { SheetHeader, WRAPPERS, type Wrapper } from "../../core/layout";

export const WRAPPER_CSS = `
.swatch { flex: none; display: block; width: 32px; height: 32px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--hairline); }
#wrapper-sheet form { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-sm); margin: 0; }
#wrapper-sheet button.pick { display: flex; flex-direction: column; align-items: center; gap: var(--space-xs); width: 100%; min-height: 48px; margin: 0; padding: var(--space-sm) 0; border: 0; border-radius: var(--radius-button); box-shadow: none; background: transparent; color: var(--fg); font: 600 14px/1.3 var(--font); }
#wrapper-sheet button.pick .swatch { width: 48px; height: 48px; }
#wrapper-sheet button.pick[aria-pressed="true"] .swatch { outline: 2px solid var(--fg); outline-offset: 2px; }
#wrapper-sheet button.pick:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;

export function Swatch({ wrapper }: { wrapper: Wrapper }) {
  return <span class="swatch" style={`background: ${WRAPPERS[wrapper].fill}`} aria-hidden="true" />;
}

// The same markup as the host event page's other setting rows.
export function WrapperRow({ wrapper }: { wrapper: Wrapper }) {
  return (
    <button type="button" class="secondary setting-row" data-sheet="wrapper-sheet" id="wrapper-change">
      {raw(PALETTE_ICON)}
      <span class="about">
        <span class="title">Colour</span>
        <span class="hint">The colour across the top of the guest page.</span>
      </span>
      <span class="value">
        <span id="wrapper-name">{WRAPPERS[wrapper].label}</span>
      </span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

// A free event keeps the row so the host knows the colour exists; it opens the upgrade sheet instead.
export function PaidWrapperRow() {
  return (
    <button type="button" class="secondary setting-row paid-only" data-sheet="upgrade-sheet" id="wrapper-change">
      {raw(PALETTE_ICON)}
      <span class="about">
        <span class="title">Colour</span>
        <span class="hint">The colour across the top of the guest page.</span>
      </span>
      <span class="plan-stamp">Paid plan</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

export function WrapperSheet({ eventId, wrapper }: { eventId: number; wrapper: Wrapper }) {
  return (
    <dialog id="wrapper-sheet" class="sheet" aria-labelledby="wrapper-title">
      <SheetHeader>
        <h2 id="wrapper-title">Colour</h2>
      </SheetHeader>
      <form method="post" action={`/host/events/${eventId}/wrapper`}>
        <input type="hidden" name="wrapper" value={wrapper} />
        {(Object.keys(WRAPPERS) as Wrapper[]).map((key) => (
          <button type="submit" class="secondary pick" data-wrapper={key} aria-pressed={key === wrapper ? "true" : "false"}>
            <Swatch wrapper={key} />
            {WRAPPERS[key].label}
          </button>
        ))}
      </form>
    </dialog>
  );
}
