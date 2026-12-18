import { byId } from "./find";

export const TOAST_MS = 3000;

const toast = byId("toast");
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string, ms = TOAST_MS): void {
  toast.textContent = message;
  if (toast.matches(":popover-open")) toast.hidePopover();
  toast.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

export function hideToast(): void {
  clearTimeout(toastTimer);
  toast.hidePopover();
}
