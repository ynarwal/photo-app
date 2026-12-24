import { mayClose } from "../../../../client/dom/may-close";
import { onTapOutside } from "../../../../client/dom/tap-outside";
import { dragOffset, shouldCloseSheet } from "../_sheet-swipe";

const CLOSE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function targetOf(e: Event): Element {
  return e.target as Element;
}

// Sheets: swipe down to close, Escape and back button close, focus stays inside
export function setUpGuestSheets(openerOf: (sheet: HTMLDialogElement) => HTMLElement): () => Promise<void> {
  // Closing a sheet steps back off its history entry. Closing two in one tick must step back once, not leave the page.
  let isLeavingSheetEntry = false;
  let onStepBackDone: (() => void)[] = [];
  const STEP_BACK_WAIT_MS = 1000;
  // A URL written before the step back lands would be undone by it.
  function afterSheetStepBack(): Promise<void> {
    const isStepBackDue = history.state?.sheet && document.querySelector("dialog.sheet[open]") === null;
    if (!isLeavingSheetEntry && !isStepBackDue) return Promise.resolve();
    return new Promise((resolve) => {
      onStepBackDone.push(resolve);
      setTimeout(resolve, STEP_BACK_WAIT_MS);
    });
  }

  function setUpSheet(sheet: HTMLDialogElement): void {
    const close = (): void => {
      if (mayClose(sheet)) sheet.close();
    };
    sheet.addEventListener("click", (e) => {
      if (targetOf(e).closest(".cancel")) close();
    });
    sheet.addEventListener("cancel", (e) => {
      if (e.target === sheet && !mayClose(sheet)) e.preventDefault();
    });
    let startY: number | null = null;
    if (!sheet.querySelector(".sheet-header")) {
      const x = document.createElement("button");
      x.type = "button";
      x.className = "sheet-x";
      x.setAttribute("aria-label", "Close");
      x.innerHTML = CLOSE_SVG;
      x.addEventListener("click", close);
      sheet.prepend(x);
    }
    onTapOutside(sheet, close);
    const isScrolledInside = (target: Element): boolean => {
      for (let el: Element | null = target; el && el !== sheet.parentNode; el = el.parentElement) {
        if (el.scrollTop > 0) return true;
      }
      return false;
    };
    const beginDrag = (y: number, target: Element): void => {
      sheet.classList.remove("springing");
      startY = isScrolledInside(target) ? null : y;
    };
    const moveDrag = (y: number): boolean => {
      if (startY === null) return false;
      const offset = dragOffset(y - startY);
      sheet.style.transform = offset > 0 ? "translateY(" + offset + "px)" : "";
      return offset > 0;
    };
    const endDrag = (y: number, isCancelled: boolean): void => {
      if (startY === null) return;
      const dy = y - startY;
      startY = null;
      if (shouldCloseSheet(dy, isCancelled)) {
        sheet.style.transform = "";
        close();
        return;
      }
      sheet.classList.add("springing");
      sheet.style.transform = "";
      setTimeout(() => sheet.classList.remove("springing"), 200);
    };
    // Touch has its own handlers so a drag can stop the sheet from scrolling.
    sheet.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") beginDrag(e.clientY, targetOf(e));
    });
    sheet.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch") moveDrag(e.clientY);
    });
    sheet.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "touch") endDrag(e.clientY, false);
    });
    sheet.addEventListener("pointercancel", (e) => {
      if (e.pointerType !== "touch") endDrag(e.clientY, true);
    });
    let lastTouchY = 0;
    sheet.addEventListener(
      "touchstart",
      (e) => {
        lastTouchY = e.touches[0]!.clientY;
        beginDrag(lastTouchY, targetOf(e));
      },
      { passive: true },
    );
    sheet.addEventListener(
      "touchmove",
      (e) => {
        lastTouchY = e.touches[0]!.clientY;
        const isDragging = moveDrag(lastTouchY);
        if (isDragging && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
    sheet.addEventListener("touchend", () => endDrag(lastTouchY, false));
    sheet.addEventListener("touchcancel", () => endDrag(lastTouchY, true));
    sheet.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const stops = [...sheet.querySelectorAll<HTMLElement & { disabled?: boolean }>("a[href], input, select, textarea, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0])!.focus();
    });
    const showSheet = sheet.showModal.bind(sheet);
    sheet.showModal = () => {
      if (!history.state?.sheet) history.pushState({ sheet: true }, "");
      showSheet();
    };
    sheet.addEventListener("close", () => {
      // The browser has already given focus back, except in Safari, which doesn't focus a tapped button.
      const isFocusLost = document.activeElement === null || document.activeElement === document.body;
      if (isFocusLost) openerOf(sheet).focus({ preventScroll: true });
      // Wait a tick: another sheet may open right after this one closes.
      setTimeout(() => {
        const isAnySheetOpen = document.querySelector("dialog.sheet[open]") !== null;
        const isOnSheetEntry = history.state?.sheet && !isLeavingSheetEntry;
        if (isAnySheetOpen || !isOnSheetEntry) return;
        isLeavingSheetEntry = true;
        history.back();
      });
    });
  }
  for (const sheet of document.querySelectorAll<HTMLDialogElement>("dialog.sheet")) setUpSheet(sheet);
  document.addEventListener("sheet-added", (e) => {
    if (e.target instanceof HTMLDialogElement) setUpSheet(e.target);
  });
  window.addEventListener("popstate", () => {
    const wasOwnStepBack = isLeavingSheetEntry;
    isLeavingSheetEntry = false;
    for (const resolve of onStepBackDone) resolve();
    onStepBackDone = [];
    const openSheets = document.querySelectorAll<HTMLDialogElement>("dialog.sheet[open]");
    // A sheet opened while our own step back was in flight stays open, with its own entry.
    if (wasOwnStepBack && openSheets.length > 0) {
      history.pushState({ sheet: true }, "");
      return;
    }
    // The one on top first. When it stays, so do those under it.
    for (const sheet of [...openSheets].reverse()) {
      if (!mayClose(sheet)) break;
      sheet.close();
    }
    // Going back already used up the entry of a sheet that stays.
    if (document.querySelector("dialog.sheet[open]")) history.pushState({ sheet: true }, "");
  });
  return afterSheetStepBack;
}
