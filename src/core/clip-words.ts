export type Counted = { photos: number; clips: number };

function wholeSeconds(durationMs: number): number {
  return Math.max(1, Math.round(durationMs / 1000));
}

// "0:12", as the grid's tiles show it.
export function clipLength(durationMs: number): string {
  const seconds = wholeSeconds(durationMs);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// "12 seconds", for a screen reader.
export function spokenClipLength(durationMs: number): string {
  const seconds = wholeSeconds(durationMs);
  return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
}

export function mediaNoun({ photos, clips }: Counted): string {
  const isOne = photos + clips === 1;
  if (clips === 0) return isOne ? "photo" : "photos";
  if (photos === 0) return isOne ? "video" : "videos";
  return "photos and videos";
}

// "1 video", "12 photos", "5 photos and videos".
export function countedMedia(counted: Counted, kind = ""): string {
  const words = [(counted.photos + counted.clips).toLocaleString("en"), kind, mediaNoun(counted)];
  return words.filter((word) => word !== "").join(" ");
}
