// The upload progress line and its screen reader announcements.
// The page elements come in through Elements so this can be tested without a browser.
import { countedPhotos } from "../../../core/counted-photos";

export type Counts = { total: number; finished: number; failed: number; blocked: number; waitingOnLimit: boolean; isEventFull?: boolean; whyNotStarted?: string | undefined; slow?: boolean; waitingForSignal?: number };
type Line = { hidden: boolean | string; textContent: string | null };
export type Elements = {
  status: Line & { replaceChildren(button: unknown): void };
  announcer: Line;
  makeRetryButton(): Line & { type: string; addEventListener(name: "click", onClick: () => void): void };
  retryAll(): void;
  onAllUploaded?(): void;
  bar?: { style: { setProperty(name: "--sent", value: string): void } };
};

const SUCCESS_STATUS_MS = 8000;
const ANNOUNCE_STEPS = 4;

const SLOW_MESSAGE = "Slow connection. Your photos will keep trying.";

function retryWords({ failed, waitingOnLimit, isEventFull, whyNotStarted }: Counts): string {
  if (whyNotStarted) return `${countedPhotos(failed)} ${failed === 1 ? "wasn’t" : "weren’t"} added. ${whyNotStarted} Then tap to send ${failed === 1 ? "it" : "them"}`;
  if (isEventFull) return `This event is full, so ${countedPhotos(failed)} ${failed === 1 ? "wasn’t" : "weren’t"} added. Once the host makes room, tap to send ${failed === 1 ? "it" : "them"}`;
  if (waitingOnLimit) return `${countedPhotos(failed)} waiting. You’ve added the most allowed in an hour, so ${failed === 1 ? "it’ll be sent by itself" : "they’ll be sent by themselves"} later.`;
  return failed + " didn’t upload, tap to retry";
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
    const { total, finished, failed, blocked, slow, waitingForSignal = 0 } = counts;
    clearTimeout(hideTimer);
    bar?.style.setProperty("--sent", String(sentShare(counts)));
    status.hidden = total === 0;
    const isUploading = finished + failed + blocked < total;
    (globalThis as { onbeforeunload?: unknown }).onbeforeunload = isUploading ? warnBeforeLeaving : null;
    if (waitingForSignal > 0) {
      showTrouble(`${countedPhotos(waitingForSignal)} waiting for signal`);
      return;
    }
    if (isUploading && slow) {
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
    if (!failed && !blocked) {
      status.textContent = total === 1 ? "Photo uploaded" : "All " + total + " uploaded";
      announce(status.textContent);
      onAllUploaded?.();
      hideTimer = setTimeout(() => {
        status.hidden = true;
      }, SUCCESS_STATUS_MS);
      return;
    }
    if (!failed) {
      status.textContent = `${countedPhotos(blocked)} can’t be uploaded. Tap ${blocked === 1 ? "it" : "one"} to see why.`;
      announce(status.textContent);
      return;
    }
    const button = makeRetryButton();
    button.type = "button";
    button.textContent = retryWords(counts);
    button.addEventListener("click", retryAll);
    status.replaceChildren(button);
    announce(button.textContent);
  };
}
