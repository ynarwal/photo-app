// What happens to a video between picking and sending: it is checked, its smaller copy is made, and it is sent.
// One video at a time goes through each step, and photos never wait for any of them.
import type { PhotoDetails } from "./_exif";
import type { StartedClip } from "./_clip-parts";

export type Still = { thumb: Blob; display: Blob };
export type CheckedClip = { durationMs: number; width: number; height: number; still: Still | null; details: PhotoDetails };
export type ShownClip = CheckedClip & { still: Still };
// `copy` is null when the original is what the event plays. `timesLost` counts how often the server forgot the parts already sent.
export type ClipWork = { checked: ShownClip | null; isCopyDone: boolean; copy: Blob | null; upload: StartedClip | null; timesLost: number };

export type LaneState = { isChecking: boolean; isCopying: boolean; isSending: boolean; canPrepare: boolean; isOnline: boolean };
type Queued = { state: string; clip: ClipWork | null };

const MAX_COPIES_WAITING = 2;

export function newClip(): ClipWork {
  return { checked: null, isCopyDone: false, copy: null, upload: null, timesLost: 0 };
}

export function isPreparing({ state, clip }: Queued): boolean {
  return state !== "failed" && clip !== null && !clip.isCopyDone;
}

export function nextClipSteps<Item extends Queued>(unsent: Item[], lane: LaneState): { check: Item | undefined; copy: Item | undefined; send: Item | undefined } {
  const queued = unsent.filter(({ state, clip }) => clip && state === "waiting");
  const ready = queued.filter(({ clip }) => clip?.isCopyDone);
  const canCheck = lane.canPrepare && !lane.isChecking;
  const canCopy = lane.canPrepare && !lane.isCopying && ready.length < MAX_COPIES_WAITING;
  const canSend = lane.isOnline && !lane.isSending;
  return {
    check: canCheck ? queued.find(({ clip }) => clip?.checked === null) : undefined,
    copy: canCopy ? queued.find(({ clip }) => clip?.checked && !clip.isCopyDone) : undefined,
    send: canSend ? ready[0] : undefined,
  };
}
