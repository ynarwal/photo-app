// The upload progress line and its screen reader announcements.
// The page elements come in through Elements so this can be tested without a browser.

export type Counts = { total: number; finished: number; failed: number; blocked: number; waitingOnLimit: boolean; slow?: boolean };
type Line = { hidden: boolean | string; textContent: string | null };
export type Elements = {
  status: Line & { replaceChildren(button: unknown): void };
  announcer: Line;
  makeRetryButton(): Line & { type: string; addEventListener(name: "click", onClick: () => void): void };
  retryAll(): void;
  onAllUploaded?(): void;
};

const SUCCESS_STATUS_MS = 4000;
const ANNOUNCE_STEPS = 4;
const SLOW_MESSAGE = "Slow connection. Your photos will keep trying.";

function warnBeforeLeaving(event: { preventDefault(): void; returnValue: unknown }): void {
  event.preventDefault();
  event.returnValue = "";
}

export function createUploadStatus({ status, announcer, makeRetryButton, retryAll, onAllUploaded }: Elements): (counts: Counts) => void {
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let announcedStep = -1;

  function announce(text: string): void {
    announcedStep = -1;
    announcer.textContent = text;
  }

  return function show({ total, finished, failed, blocked, waitingOnLimit, slow }: Counts): void {
    clearTimeout(hideTimer);
    status.hidden = total === 0;
    const isUploading = finished + failed + blocked < total;
    (globalThis as { onbeforeunload?: unknown }).onbeforeunload = isUploading ? warnBeforeLeaving : null;
    if (isUploading && slow) {
      status.textContent = SLOW_MESSAGE;
      if (announcer.textContent !== SLOW_MESSAGE) announcer.textContent = SLOW_MESSAGE;
      announcedStep = -1;
      return;
    }
    if (isUploading) {
      status.textContent = "Uploading " + (finished + 1) + " of " + (total - failed - blocked);
      const step = Math.floor((finished * ANNOUNCE_STEPS) / total);
      if (step === announcedStep) return;
      announcedStep = step;
      announcer.textContent = status.textContent;
      return;
    }
    if (!failed && !blocked) {
      status.textContent = "All " + total + " uploaded";
      announce(status.textContent);
      onAllUploaded?.();
      hideTimer = setTimeout(() => {
        status.hidden = true;
      }, SUCCESS_STATUS_MS);
      return;
    }
    if (!failed) {
      status.textContent = blocked + (blocked === 1 ? " photo can’t be uploaded. Tap it to see why." : " photos can’t be uploaded. Tap one to see why.");
      announce(status.textContent);
      return;
    }
    const button = makeRetryButton();
    button.type = "button";
    button.textContent = waitingOnLimit ? failed + " waiting for the hourly limit, will retry in a while. Tap to retry now" : failed + " didn’t upload, tap to retry";
    button.addEventListener("click", retryAll);
    status.replaceChildren(button);
    announce(button.textContent);
  };
}
