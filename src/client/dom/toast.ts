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

// Safari before 17 and Chrome before 114 have no popovers, so there a class shows the message.
const hasPopovers = "showPopover" in HTMLElement.prototype;
const isShown = () => (hasPopovers ? toast.matches(":popover-open") : toast.classList.contains("shown"));
const lastTurn = () => Number(toast.dataset.turn ?? 0);

function noteDialogs(changes: MutationRecord[]): void {
  const changed = changes.map((change) => change.target).filter((target) => target instanceof HTMLDialogElement);
  openDialogs = dialogsInFront(openDialogs, changed);
}

function moveToFront(): void {
  const front = openDialogs.at(-1) ?? document.body;
  if (isShown() && toast.parentElement === front) return;
  front.append(toast);
  if (hasPopovers) toast.showPopover();
  else toast.classList.add("shown");
}

const dialogWatch = new MutationObserver((changes) => {
  noteDialogs(changes);
  if (isShown()) moveToFront();
});
dialogWatch.observe(document, { subtree: true, attributeFilter: ["open"] });

const toasts = createToasts({
  turn: () => (isShown() ? lastTurn() : null),
  show(message, kind) {
    const turn = lastTurn() + 1;
    toast.dataset.kind = kind;
    toast.dataset.turn = String(turn);
    noteDialogs(dialogWatch.takeRecords());
    moveToFront();
    words.textContent = "";
    clearTimeout(speakTimer);
    speakTimer = setTimeout(() => {
      if (lastTurn() === turn) words.textContent = message;
    }, SPEAK_AFTER_MS);
  },
  hide() {
    clearTimeout(speakTimer);
    const hadFocus = toast.contains(document.activeElement);
    if (hasPopovers) toast.hidePopover();
    else toast.classList.remove("shown");
    words.textContent = "";
    if (hadFocus && focusBefore instanceof HTMLElement) focusBefore.focus();
    document.body.append(toast);
  },
});

dismissButton.addEventListener("focus", (e) => {
  focusBefore = e.relatedTarget;
});
dismissButton.addEventListener("click", toasts.dismiss);
// Captured, so an Escape that closes a failure does nothing else on the page. A passing message leaves Escape to the page.
document.addEventListener("keydown", (e) => {
  const isForMessage = e.key === "Escape" && openDialogs.length === 0 && toast.dataset.kind === "failure";
  if (isForMessage && toasts.dismiss()) e.stopPropagation();
}, { capture: true });
// A drag that starts on the message must not pull the sheet it sits in.
for (const type of ["pointerdown", "touchstart"]) toast.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

export const { showToast, showError, hideToast } = toasts;

const CARRYING_ON = ["pointerdown", "keydown", "wheel"];

// Stays until the person dismisses it or carries on using the page.
export function showNotice(message: string): void {
  toasts.showNotice(message);
  const hideOnUse = (e: Event) => {
    if (e.target instanceof Node && toast.contains(e.target)) return;
    for (const type of CARRYING_ON) document.removeEventListener(type, hideOnUse, { capture: true });
    toasts.hideToast(message);
  };
  for (const type of CARRYING_ON) document.addEventListener(type, hideOnUse, { capture: true, passive: true });
}
