import { refocusAfterBusy } from "./busy";
import { mayClose } from "./may-close";
import { onTapOutside } from "./tap-outside";

const SWIPE_CLOSE = 60;
const CLOSE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const openers = new WeakMap<HTMLDialogElement, Element>();

export function openSheet(sheet: HTMLDialogElement) {
  if (document.activeElement) openers.set(sheet, document.activeElement);
  sheet.showModal();
}

export function closeSheet(sheet: HTMLDialogElement) {
  if (mayClose(sheet)) sheet.close();
}

export function setUpSheet(sheet: HTMLDialogElement) {
  sheet.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeSheet(sheet);
  });
  for (const cancel of sheet.querySelectorAll(".cancel")) cancel.addEventListener("click", () => closeSheet(sheet));
  let startY: number | null = null;
  if (!sheet.querySelector(".sheet-header")) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "sheet-x";
    x.setAttribute("aria-label", "Close");
    x.innerHTML = CLOSE_SVG;
    x.addEventListener("click", () => closeSheet(sheet));
    sheet.prepend(x);
  }
  onTapOutside(sheet, () => closeSheet(sheet));
  sheet.addEventListener("pointerdown", (e) => { startY = sheet.scrollTop === 0 ? e.clientY : null; });
  sheet.addEventListener("pointerup", (e) => {
    if (startY !== null && e.clientY - startY > SWIPE_CLOSE) closeSheet(sheet);
    startY = null;
  });
  sheet.addEventListener("pointercancel", () => { startY = null; });
  // Real touch drags make the browser pan and cancel pointer events, but touch events still end.
  let touchStartY: number | null = null;
  sheet.addEventListener("touchstart", (e) => { touchStartY = sheet.scrollTop === 0 ? e.touches[0]!.clientY : null; }, { passive: true });
  sheet.addEventListener("touchend", (e) => {
    const endY = e.changedTouches[0]!.clientY;
    if (touchStartY !== null && endY - touchStartY > SWIPE_CLOSE) closeSheet(sheet);
    touchStartY = null;
  });
  sheet.addEventListener("touchcancel", () => { touchStartY = null; });
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll<HTMLElement & { disabled?: boolean }>("a[href], input, select, textarea, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0])!.focus();
  });
  // The browser gives focus back by itself, unless a save has replaced the button that opened the sheet.
  sheet.addEventListener("close", () => refocusAfterBusy(openerOf(sheet)));
}

function openerOf(sheet: HTMLDialogElement): HTMLElement | null {
  const opener = openers.get(sheet);
  if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) return opener;
  return document.querySelector<HTMLElement>(`[data-sheet="${sheet.id}"]`);
}

for (const sheet of document.querySelectorAll<HTMLDialogElement>("dialog.sheet")) setUpSheet(sheet);
