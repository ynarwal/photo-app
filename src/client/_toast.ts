export const TOAST_MS = 8000;

type ToastView = { show(message: string): void; hide(): void };

export type Toasts = {
  showToast(message: string, ms?: number): void;
  // Stays until it is dismissed, hidden by its own words or replaced.
  showError(message: string): void;
  hideToast(message: string): void;
  dismiss(): void;
};

export function createToasts({ show, hide }: ToastView): Toasts {
  let shown: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function open(message: string): void {
    clearTimeout(timer);
    shown = message;
    show(message);
  }
  function dismiss(): void {
    clearTimeout(timer);
    if (shown === null) return;
    shown = null;
    hide();
  }
  return {
    showToast(message, ms = TOAST_MS) {
      open(message);
      timer = setTimeout(dismiss, ms);
    },
    showError: open,
    hideToast(message) {
      if (shown === message) dismiss();
    },
    dismiss,
  };
}

type Dialog = { open: boolean; isConnected: boolean };

// The open dialogs, the one in front last. Everything outside it is inert, so a message has to sit inside it.
export function dialogsInFront<D extends Dialog>(before: readonly D[], changed: readonly D[]): D[] {
  const reopened = new Set(changed);
  const kept = before.filter((dialog) => !reopened.has(dialog));
  return [...kept, ...reopened].filter((dialog) => dialog.open && dialog.isConnected);
}
