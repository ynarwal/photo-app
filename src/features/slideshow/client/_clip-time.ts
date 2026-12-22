const STALLED_CLIP_GRACE_MS = 5000;

// A clip leaves when it ends. This is how long to wait before giving up on one that stalls.
export function clipWaitMs(durationSeconds: number, playedSeconds: number): number {
  const leftSeconds = Number.isFinite(durationSeconds) ? Math.max(0, durationSeconds - playedSeconds) : 0;
  return leftSeconds * 1000 + STALLED_CLIP_GRACE_MS;
}
