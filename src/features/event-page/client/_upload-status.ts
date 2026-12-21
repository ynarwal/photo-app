// The upload progress line and its screen reader announcements.
// The page elements come in through Elements so this can be tested without a browser.

// `originalsLeft` counts photos already in the event whose full-size copy is still to be sent.
export type Counts = { total: number; finished: number; failed: number; blocked: number; waitingOnLimit: boolean; slow?: boolean; waitingForSignal?: number; originalsLeft?: number };
type Line = { hidden: boolean | string; textContent: string | null };
export type Elements = {
  status: Line & { replaceChildren(button: unknown): void };
  announcer: Line;
  makeRetryButton(): Line & { type: string; addEventListener(name: "click", onClick: () => void): void };
  retryAll(): void;
  onAllUploaded?(): void;
  bar?: { style: { setProperty(name: "--sent", value: string): void } };
};

const SUCCESS_STATUS_MS = 4000;
const ANNOUNCE_STEPS = 4;
const SLOW_MESSAGE = "Slow connection. Your photos will keep trying.";
const ORIGINALS_MESSAGE = "Sending full-size copies";

export function originalsLine(left: number): string {
  return `${ORIGINALS_MESSAGE} (${left} left)`;
}

// How far the progress line along the bottom bar's top edge reaches, from 0 to 1.
export function sentShare({ total, finished }: Counts): number {
  if (total === 0) return 0;
  return finished / total;
}

function warnBeforeLeaving(event: { preventDefault(): void; returnValue: unknown }): void {
  event.preventDefault();
  event.returnValue = "";
}

export function createUploadStatus({ status, announcer, makeRetryButton, retryAll, onAllUploaded, bar }: Elements): (counts: Counts) => void {
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let announcedStep = -1;

  function announce(text: string): void {
    announcedStep = -1;
    announcer.textContent = text;
  }

  function showTrouble(message: string): void {
    status.textContent = message;
    if (announcer.textContent !== message) announce(message);
    announcedStep = -1;
  }

  return function show(counts: Counts): void {
    const { total, finished, failed, blocked, waitingOnLimit, slow, waitingForSignal = 0, originalsLeft = 0 } = counts;
    clearTimeout(hideTimer);
    bar?.style.setProperty("--sent", String(sentShare(counts)));
    status.hidden = total === 0 && originalsLeft === 0;
    const isUploading = finished + failed + blocked < total;
    const isSendingOriginals = !isUploading && originalsLeft > 0;
    (globalThis as { onbeforeunload?: unknown }).onbeforeunload = isUploading || isSendingOriginals ? warnBeforeLeaving : null;
    if (waitingForSignal > 0) {
      showTrouble(waitingForSignal + (waitingForSignal === 1 ? " photo" : " photos") + " waiting for signal");
      return;
    }
    if ((isUploading || isSendingOriginals) && slow) {
      showTrouble(SLOW_MESSAGE);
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
    if (isSendingOriginals && !failed && !blocked) {
      status.textContent = originalsLine(originalsLeft);
      if (!announcer.textContent?.startsWith(ORIGINALS_MESSAGE)) announce(status.textContent);
      return;
    }
    if (total === 0) return;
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
