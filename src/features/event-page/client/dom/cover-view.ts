import { shouldCloseSheet } from "../_sheet-swipe";

export function setUpCoverView(): void {
  const opener = document.getElementById("cover-open");
  const view = document.querySelector<HTMLDialogElement>("#cover-view");
  if (!opener || !view) return;
  let startY: number | null = null;

  opener.addEventListener("click", () => view.showModal());
  view.addEventListener("click", (e) => {
    const isOnMessage = e.target instanceof Element && e.target.closest("#toast") !== null;
    if (!isOnMessage) view.close();
  });
  view.addEventListener("touchstart", (e) => {
    const [finger, ...others] = e.touches;
    startY = finger && others.length === 0 ? finger.clientY : null;
  }, { passive: true, capture: true });
  view.addEventListener("touchend", (e) => {
    const finger = e.changedTouches[0];
    if (startY !== null && finger && shouldCloseSheet(finger.clientY - startY, false)) view.close();
    startY = null;
  });
}
