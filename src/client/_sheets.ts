const SWIPE_CLOSE = 60;
let opener: Element | null = null;

export function openSheet(sheet: HTMLDialogElement) {
  opener = document.activeElement;
  sheet.showModal();
}

export function setUpSheet(sheet: HTMLDialogElement) {
  for (const cancel of sheet.querySelectorAll(".cancel")) cancel.addEventListener("click", () => sheet.close());
  let startY: number | null = null;
  if (!sheet.querySelector(".sheet-header")) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "sheet-x";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    x.addEventListener("click", () => sheet.close());
    sheet.prepend(x);
  }
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener("pointerdown", (e) => { startY = sheet.scrollTop === 0 ? e.clientY : null; });
  sheet.addEventListener("pointerup", (e) => {
    if (startY !== null && e.clientY - startY > SWIPE_CLOSE) sheet.close();
    startY = null;
  });
  sheet.addEventListener("pointercancel", () => { startY = null; });
  // Real touch drags make the browser pan and cancel pointer events, but touch events still end.
  let touchStartY: number | null = null;
  sheet.addEventListener("touchstart", (e) => { touchStartY = sheet.scrollTop === 0 ? e.touches[0]!.clientY : null; }, { passive: true });
  sheet.addEventListener("touchend", (e) => {
    const endY = e.changedTouches[0]!.clientY;
    if (touchStartY !== null && endY - touchStartY > SWIPE_CLOSE) sheet.close();
    touchStartY = null;
  });
  sheet.addEventListener("touchcancel", () => { touchStartY = null; });
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button")].filter((el) => !el.disabled && !el.closest("[hidden]") && el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0])!.focus();
  });
  sheet.addEventListener("close", () => (opener as HTMLElement | null)?.focus());
}

for (const sheet of document.querySelectorAll<HTMLDialogElement>("dialog.sheet")) setUpSheet(sheet);
