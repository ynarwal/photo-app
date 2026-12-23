import { keyResult, mayHideBar, stopsScroll } from "../_viewer-bar";

type BarHost = {
  viewer: HTMLDialogElement;
  bar: HTMLElement;
  commentsPanel: HTMLElement | null;
  wide: MediaQueryList;
  isZoomed(): boolean;
  commentsOpen(): boolean;
  step(delta: -1 | 1): void;
};

const BAR_HIDE_MS = 3000;

export function setUpBar({ viewer, bar, commentsPanel, wide, isZoomed, commentsOpen, step }: BarHost) {
  const isSheetOpen = () => document.querySelector("dialog[open]:not(#viewer)") !== null;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let isHovered = false;

  function hasFocus(): boolean {
    const focused = document.activeElement;
    return bar.contains(focused) || commentsPanel?.contains(focused) === true;
  }

  function hideIfAllowed() {
    const mayHide = mayHideBar({ isZoomed: isZoomed(), isWide: wide.matches, isHovered, hasFocus: hasFocus(), isSheetOpen: isSheetOpen(), isCommentsOpen: commentsOpen() });
    if (mayHide) bar.classList.add("away");
    else revealBar();
  }

  function revealBar() {
    bar.classList.remove("away");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideIfAllowed, BAR_HIDE_MS);
  }

  bar.addEventListener("pointerenter", () => {
    isHovered = true;
    revealBar();
  });
  bar.addEventListener("pointerleave", () => {
    isHovered = false;
    revealBar();
  });
  for (const part of [bar, commentsPanel]) {
    part?.addEventListener("focusin", revealBar);
    part?.addEventListener("focusout", revealBar);
  }
  bar.addEventListener("click", revealBar);
  // On document, because focus falls back to the body when the focused button hides or is disabled.
  document.addEventListener("keydown", (e) => {
    if (!viewer.open || e.defaultPrevented) return;
    const isTyping = e.target instanceof HTMLInputElement;
    const result = keyResult({ key: e.key, isTyping, isSheetOpen: isSheetOpen() });
    if (stopsScroll(result, e.altKey || e.ctrlKey || e.metaKey)) e.preventDefault();
    if (result.step !== 0) step(result.step);
    if (result.isBarShown) revealBar();
  });

  return { revealBar, stopHiding: () => clearTimeout(hideTimer) };
}
