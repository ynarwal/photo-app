// What the clip on screen is doing. "blocked" waits for the guest to press play, and "failed" can't be played on this device.
export type Phase = "loading" | "playing" | "stalled" | "paused" | "blocked" | "failed";

export function isWaiting(phase: Phase): boolean {
  return phase === "loading" || phase === "stalled";
}

export function isStopped(phase: Phase): boolean {
  return phase === "paused" || phase === "blocked";
}

// With reduced motion on, clips wait for the guest until they have pressed play once.
export function startsByItself({ reducesMotion, hasPressedPlay }: { reducesMotion: boolean; hasPressedPlay: boolean }): boolean {
  return !reducesMotion || hasPressedPlay;
}

export type Tap = "play" | "pause" | "turn-sound-on" | "nothing";

// The first tap turns the sound on, since clips start silent. After that a tap pauses and plays.
export function tapMeans(phase: Phase, { isMuted, hadSound }: { isMuted: boolean; hadSound: boolean }): Tap {
  if (phase === "failed") return "nothing";
  if (isStopped(phase)) return "play";
  return isMuted && !hadSound ? "turn-sound-on" : "pause";
}

export type KeyAction = "toggle-play" | "toggle-sound";

// Space and Enter belong to a focused button or link, and every key to a comment being typed.
export function keyMeans(key: string, focusedTag: string): KeyAction | null {
  const isOnControl = focusedTag === "BUTTON" || focusedTag === "A";
  if (focusedTag === "INPUT") return null;
  if (key === "m" || key === "M") return "toggle-sound";
  if (key === " " && !isOnControl) return "toggle-play";
  return null;
}

export type RefusedPlay = "ignore" | "play-muted" | "wait-for-tap";

// A quick swipe interrupts play() with an AbortError, which isn't the browser refusing to play.
export function afterRefusedPlay(errorName: string, isMuted: boolean): RefusedPlay {
  if (errorName !== "NotAllowedError") return "ignore";
  return isMuted ? "wait-for-tap" : "play-muted";
}

export type Broken = "gone" | "unplayable" | "offline";

// Browsers report a deleted clip, a format they can't play and a lost connection as the same error, so the page asks for the clip's first byte.
export function whyBroken(status: number | null): Broken {
  if (status === null || status >= 500) return "offline";
  return status === 200 || status === 206 ? "unplayable" : "gone";
}
