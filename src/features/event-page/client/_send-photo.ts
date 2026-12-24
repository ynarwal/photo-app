import { serverWords } from "./_server-words";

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
  if (status === 429) return { kind: "limited", message: (serverWords(responseText) ?? "Too many photos.") + " Try again in a while." };
  const isTemporary = status >= 500 || status === 408;
  if (isTemporary) return { kind: "temporary", message: "The server was busy." };
  const words = serverWords(responseText);
  const isLinkGone = status === 404 && words === null && responseText !== "";
  if (isLinkGone) return { kind: "turned-down", message: "This event’s link has stopped working. Ask the host for a new one." };
  return { kind: "turned-down", message: words ?? "The server turned it down." };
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
