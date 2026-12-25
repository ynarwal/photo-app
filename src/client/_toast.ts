export const TOAST_MS = 8000;

// Every page script has its own copy of this module, all sharing one message area.
// So the area numbers each message, and turn() is the number now on screen or null.
type Kind = "passing" | "failure";
type ToastView = { turn(): number | null; show(message: string, kind: Kind): void; hide(): void };

export type Toasts = {
  showToast(message: string, ms?: number): void;
  // Stays until it is dismissed, hidden by its own words or replaced.
  showError(message: string): void;
  // Passes like any message, but has no timer: it stays until it is dismissed, hidden or replaced.
  showNotice(message: string): void;
  hideToast(message: string): void;
  // Closes the message on screen, whichever script showed it, and says whether there was one.
  dismiss(): boolean;
};

export function createToasts({ turn, show, hide }: ToastView): Toasts {
  let mine: { message: string; turn: number | null } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const isMineShown = () => mine !== null && mine.turn !== null && mine.turn === turn();

  function showAs(kind: Kind, message: string): void {
    clearTimeout(timer);
    show(message, kind);
    mine = { message, turn: turn() };
  }
  function hideMine(): void {
    if (isMineShown()) hide();
  }
  return {
    showToast(message, ms = TOAST_MS) {
      showAs("passing", message);
      timer = setTimeout(hideMine, ms);
    },
    showError: (message) => showAs("failure", message),
    showNotice: (message) => showAs("passing", message),
    hideToast(message) {
      if (mine?.message === message) hideMine();
    },
    dismiss() {
      if (turn() === null) return false;
      hide();
      return true;
    },
  };
}

type Dialog = { open: boolean; isConnected: boolean };

// The open dialogs, the one in front last. Everything outside it is inert, so a message has to sit inside it.
export function dialogsInFront<D extends Dialog>(before: readonly D[], changed: readonly D[]): D[] {
  const reopened = new Set(changed);
  const kept = before.filter((dialog) => !reopened.has(dialog));
  return [...kept, ...reopened].filter((dialog) => dialog.open && dialog.isConnected);
}
