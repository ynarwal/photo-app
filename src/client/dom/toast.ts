import { createToasts, dialogsInFront } from "../_toast";
import { byId } from "./find";

// A screen reader only speaks words that change in a message area it already knows about.
const SPEAK_AFTER_MS = 100;

const toast = byId("toast");
const words = byId("toast-message");
const dismissButton = byId("toast-dismiss");

let openDialogs = dialogsInFront([], [...document.querySelectorAll("dialog")]);
let speakTimer: ReturnType<typeof setTimeout> | undefined;
let focusBefore: EventTarget | null = null;

const isShown = () => toast.matches(":popover-open");

function noteDialogs(changes: MutationRecord[]): void {
  const changed = changes.map((change) => change.target).filter((target) => target instanceof HTMLDialogElement);
  openDialogs = dialogsInFront(openDialogs, changed);
}

function moveToFront(): void {
  const front = openDialogs.at(-1) ?? document.body;
  if (isShown() && toast.parentElement === front) return;
  front.append(toast);
  toast.showPopover();
}

const dialogWatch = new MutationObserver((changes) => {
  noteDialogs(changes);
  if (isShown()) moveToFront();
});
dialogWatch.observe(document, { subtree: true, attributeFilter: ["open"] });

const toasts = createToasts({
  show(message) {
    noteDialogs(dialogWatch.takeRecords());
    moveToFront();
    words.textContent = "";
    clearTimeout(speakTimer);
    speakTimer = setTimeout(() => {
      words.textContent = message;
    }, SPEAK_AFTER_MS);
  },
  hide() {
    clearTimeout(speakTimer);
    const hadFocus = toast.contains(document.activeElement);
    toast.hidePopover();
    words.textContent = "";
    if (hadFocus && focusBefore instanceof HTMLElement) focusBefore.focus();
    document.body.append(toast);
  },
});

dismissButton.addEventListener("focus", (e) => {
  focusBefore = e.relatedTarget;
});
dismissButton.addEventListener("click", toasts.dismiss);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openDialogs.length === 0) toasts.dismiss();
});
// A drag that starts on the message must not pull the sheet it sits in.
for (const type of ["pointerdown", "touchstart"]) toast.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

export const { showToast, showError, hideToast } = toasts;
