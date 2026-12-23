import { isOutside } from "../_tap-outside";

// A tap on the sheet's own padding, or a drag across it, also clicks the dialog, so the point decides.
export function onTapOutside(sheet: HTMLDialogElement, close: () => void): void {
  sheet.addEventListener("click", (e) => {
    if (e.target === sheet && isOutside(sheet.getBoundingClientRect(), { x: e.clientX, y: e.clientY })) close();
  });
}
