import { bytesPerSecond } from "./_send-photo";

export const SLOW_BYTES_PER_SECOND = 100 * 1024;
export const FAST_BYTES_PER_SECOND = 1024 * 1024;
export const VERY_FAST_BYTES_PER_SECOND = 3 * 1024 * 1024;
export const DEFAULT_AT_ONCE = 2;
// The Worker holds each whole photo in memory, so more at once could run it out.
export const WORKER_MAX_AT_ONCE = 3;
export const DIRECT_MAX_AT_ONCE = 5;
export const MAX_FINISHING = 5;

export type Route = "direct" | "worker";

// Before any upload has finished there is no speed yet, so use the default.
export function uploadsAtOnce(bytesPerSecond: number | null, route: Route = "worker"): number {
  if (bytesPerSecond === null) return DEFAULT_AT_ONCE;
  if (bytesPerSecond < SLOW_BYTES_PER_SECOND) return 1;
  if (route === "direct" && bytesPerSecond > VERY_FAST_BYTES_PER_SECOND) return DIRECT_MAX_AT_ONCE;
  if (bytesPerSecond > FAST_BYTES_PER_SECOND) return WORKER_MAX_AT_ONCE;
  return DEFAULT_AT_ONCE;
}

// A photo is finishing once its files are sent and only the server's answer is left.
export type Uploads = { sending: number; finishing: number; bytesPerSecond: number | null; route: Route };

export function canStartUpload({ sending, finishing, bytesPerSecond, route }: Uploads): boolean {
  return sending < uploadsAtOnce(bytesPerSecond, route) && finishing < MAX_FINISHING;
}

export type SpeedMeter = {
  add(bytes: number): void;
  // Returns a function giving the speed of the whole connection since the start.
  start(nowMs: number): (nowMs: number) => number;
};

// Counts every upload's bytes together, because photos sent side by side share the connection.
export function createSpeedMeter(): SpeedMeter {
  let sentBytes = 0;
  return {
    add(bytes) {
      sentBytes += bytes;
    },
    start(startedAt) {
      const sentBefore = sentBytes;
      return (nowMs) => bytesPerSecond(sentBytes - sentBefore, nowMs - startedAt);
    },
  };
}
