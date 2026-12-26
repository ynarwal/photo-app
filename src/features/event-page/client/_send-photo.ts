import { serverWords } from "./_server-words";

export type SendFailure =
  | { kind: "limited"; message: string }
  | { kind: "temporary"; message: string }
  | { kind: "turned-down"; message: string }
  | { kind: "full"; message: string }
  | { kind: "not-started"; message: string }
  | { kind: "shut-out"; message: string };
export type SendOutcome = { kind: "saved" } | SendFailure;

const STALL_ABORT_MS = 30000;
const STALL_CHECK_MS = 1000;
const MIN_ELAPSED_SECONDS = 0.001;

export const LINK_GONE: SendFailure = { kind: "shut-out", message: "This link no longer works. Reload the page, or ask the host for the new link." };
const PASSWORD_CHANGED: SendFailure = { kind: "shut-out", message: "This event now needs its password. Reload the page to enter it." };

// How the server's refusal for an event with no room left begins (fullEventMessage in features/plans).
const EVENT_FULL_WORDS = "This event is full";
// And the refusals before the event starts (core/event-start.ts).
const NOT_STARTED_WORDS = "This event hasn’t started";

export const CONNECTION_DROPPED: SendFailure = { kind: "temporary", message: "The connection dropped." };

// The server's words when it already says to try again, so the guest never reads it twice.
function limitedMessage(words: string | null): string {
  const said = words ?? "Too many photos.";
  return /try again/i.test(said) ? said : said + " Try again in a while.";
}

export function responseOutcome(status: number, responseText: string): SendOutcome {
  if (status === 201) return { kind: "saved" };
  if (status === 429) return { kind: "limited", message: limitedMessage(serverWords(responseText)) };
  const isTemporary = status >= 500 || status === 408;
  if (isTemporary) return { kind: "temporary", message: "The server was busy." };
  if (status === 401) return PASSWORD_CHANGED;
  const words = serverWords(responseText);
  const isLinkGone = status === 404 && words === null && responseText !== "";
  if (isLinkGone) return LINK_GONE;
  const isEventFull = status === 403 && words !== null && words.startsWith(EVENT_FULL_WORDS);
  if (isEventFull) return { kind: "full", message: words };
  const isNotStarted = status === 403 && words !== null && words.startsWith(NOT_STARTED_WORDS);
  if (isNotStarted) return { kind: "not-started", message: words };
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
