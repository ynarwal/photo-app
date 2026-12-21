// The order of the upload queue when photos send their small copies before their originals,
// and whether a photo's record stays on the phone after an answer from the server.

export type Phase = "small copies" | "original";
type Queued = { state: string; phase: Phase };

const isQueued = (item: Queued) => item.state === "waiting" || item.state === "saving";

// Small copies always go first. An original goes only once no photo still has small copies to send.
export function nextToSend<T extends Queued>(items: T[], isReady: (item: T) => boolean): T | undefined {
  const small = items.find((i) => i.phase === "small copies" && i.state === "waiting" && isReady(i));
  if (small) return small;
  const hasSmallLeft = items.some((i) => i.phase === "small copies" && i.state !== "failed");
  if (hasSmallLeft) return undefined;
  return items.find((i) => i.phase === "original" && i.state === "waiting" && isReady(i));
}

// The next photo to make copies of, with photos still to send small copies before those waiting only on their original.
export function nextToPrepare<T extends Queued>(items: T[], isPrepared: (item: T) => boolean): T | undefined {
  const unprepared = items.filter((i) => isQueued(i) && !isPrepared(i));
  return unprepared.find((i) => i.phase === "small copies") ?? unprepared[0];
}

// Only photos still sending small copies count against the few prepared ahead of time; the rest hold their copies for the original.
export function preparedAhead<T extends Queued>(items: T[], isPrepared: (item: T) => boolean): number {
  return items.filter((i) => i.phase === "small copies" && isQueued(i) && isPrepared(i)).length;
}

// Originals still on their way, not counting those parked until the page opens again.
export function originalsLeft(items: Queued[]): number {
  return items.filter((i) => i.phase === "original" && i.state !== "failed").length;
}

export type Answer = { kind: "saved"; awaitingOriginal: boolean } | { kind: "complete" } | { kind: "gone" };

// A photo's record stays until the server has its original, so a reload sends only what is missing.
export function afterAnswer(answer: Answer): "send original" | "forget" {
  const needsOriginal = answer.kind === "saved" && answer.awaitingOriginal;
  return needsOriginal ? "send original" : "forget";
}
