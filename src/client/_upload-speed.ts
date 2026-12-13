export const SLOW_BYTES_PER_SECOND = 100 * 1024;
export const FAST_BYTES_PER_SECOND = 1024 * 1024;
export const DEFAULT_AT_ONCE = 2;

// Before any upload has finished there is no speed yet, so use the default.
export function uploadsAtOnce(bytesPerSecond: number | null): number {
  if (bytesPerSecond === null) return DEFAULT_AT_ONCE;
  if (bytesPerSecond < SLOW_BYTES_PER_SECOND) return 1;
  if (bytesPerSecond > FAST_BYTES_PER_SECOND) return 3;
  return DEFAULT_AT_ONCE;
}
