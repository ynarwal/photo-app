import { isBarInUse, keyResult, stopsScroll } from "../_viewer-bar";

type BarHost = {
  viewer: HTMLDialogElement;
  bar: HTMLElement;
  commentsPanel: HTMLElement | null;
  commentsBox: HTMLElement | null;
  commentsOpen(): boolean;
  step(delta: -1 | 1): void;
};

const BAR_HIDE_MS = 3000;

export function setUpBar({ viewer, bar, commentsPanel, commentsBox, commentsOpen, step }: BarHost) {
  const isSheetOpen = () => document.querySelector("dialog[open]:not(#viewer)") !== null;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let isHovered = false;

  function hasFocus(): boolean {
    const focused = document.activeElement;
    const isOnArrow = focused !== null && focused.matches(".step:focus-visible");
    return isOnArrow || bar.contains(focused) || commentsPanel?.contains(focused) === true;
  }

  function hideUnlessInUse() {
    if (isBarInUse({ isHovered, hasFocus: hasFocus(), isSheetOpen: isSheetOpen(), isCommentsOpen: commentsOpen() })) {
      revealBar();
      return;
    }
    viewer.classList.add("bar-away");
    bar.classList.add("away");
  }

  function revealBar() {
    viewer.classList.remove("bar-away");
    bar.classList.remove("away");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideUnlessInUse, BAR_HIDE_MS);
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
  commentsBox?.addEventListener("scroll", revealBar);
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
