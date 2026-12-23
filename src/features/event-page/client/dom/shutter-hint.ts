import { byId } from "../../../../client/dom/find";

const SHOWN_MS = 5000;

export function showShutterHint(shutter: HTMLElement): void {
  const hint = byId("shutter-hint");
  const button = document.createElement("button");
  button.type = "button";
  // The shutter does the same and stays, so the hint isn't a second stop for the Tab key.
  button.tabIndex = -1;
  button.textContent = "Tap to add your photos";
  hint.replaceChildren(button);
  hint.classList.add("shown");

  function hide(): void {
    clearTimeout(timer);
    removeEventListener("pointerdown", hideUnlessTapped, true);
    const isReplaced = !hint.contains(button);
    if (isReplaced) return;
    hint.classList.remove("shown");
    hint.replaceChildren();
  }
  function hideUnlessTapped(e: PointerEvent): void {
    if (e.target !== button) hide();
  }
  const timer = setTimeout(hide, SHOWN_MS);
  addEventListener("pointerdown", hideUnlessTapped, true);
  button.addEventListener("click", () => {
    hide();
    shutter.click();
  });
}
