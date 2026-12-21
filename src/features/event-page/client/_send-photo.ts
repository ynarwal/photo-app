export type SendFailure =
  | { kind: "limited"; message: string }
  | { kind: "temporary"; message: string }
  | { kind: "turned-down"; message: string };
export type SendOutcome = { kind: "saved" } | SendFailure;

const STALL_ABORT_MS = 30000;
const STALL_CHECK_MS = 1000;
const MIN_ELAPSED_SECONDS = 0.001;

export const CONNECTION_DROPPED: SendFailure = { kind: "temporary", message: "The connection dropped." };

export function responseOutcome(status: number, responseText: string): SendOutcome {
  if (status === 201) return { kind: "saved" };
  if (status === 429) return { kind: "limited", message: (responseText || "Too many photos.") + " Try again in a while." };
  const isTemporary = status >= 500 || status === 408;
  if (isTemporary) return { kind: "temporary", message: "The server was busy." };
  return { kind: "turned-down", message: responseText || "The server turned it down." };
}

// With the small copies sent first and the flag switched off since the page loaded, the server asks for the whole photo.
export function asksForWholePhoto(status: number, responseText: string): boolean {
  if (status !== 409) return false;
  try {
    return JSON.parse(responseText).sendWhole === true;
  } catch {
    return false;
  }
}

// What the server said about a photo's original sent after its small copies. "gone" means the photo was deleted, or isn't this guest's.
export type OriginalOutcome = { kind: "complete" } | { kind: "gone" } | SendFailure;

export function originalOutcome(status: number, responseText: string): OriginalOutcome {
  if (status === 200) return { kind: "complete" };
  if (status === 404) return { kind: "gone" };
  const isTemporary = status === 409 || status === 408 || status === 429 || status >= 500;
  if (isTemporary) return { kind: "temporary", message: "The full-size copy didn’t arrive." };
  return { kind: "turned-down", message: responseText || "The server turned it down." };
}

export function stallTiming(overrideMs: number | undefined): { stallMs: number; checkEveryMs: number } {
  const stallMs = overrideMs ?? STALL_ABORT_MS;
  return { stallMs, checkEveryMs: Math.min(STALL_CHECK_MS, stallMs) };
}

export function isStalled(nowMs: number, lastProgressAtMs: number, stallMs: number): boolean {
  return nowMs - lastProgressAtMs >= stallMs;
}

export function bytesPerSecond(sentBytes: number, elapsedMs: number): number {
  return sentBytes / Math.max(MIN_ELAPSED_SECONDS, elapsedMs / 1000);
}
