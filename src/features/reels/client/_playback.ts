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

export type KeyAction = "next" | "previous" | "step-right" | "step-left" | "toggle-play" | "toggle-sound";

// Space and Enter belong to a focused button or link.
export function keyMeans(key: string, focusedTag: string): KeyAction | null {
  const isOnControl = focusedTag === "BUTTON" || focusedTag === "A";
  if (key === "ArrowDown" || key === "PageDown") return "next";
  if (key === "ArrowUp" || key === "PageUp") return "previous";
  if (key === "ArrowRight") return "step-right";
  if (key === "ArrowLeft") return "step-left";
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

const MOST_CROPPED = 0.2;

type Size = { width: number; height: number };

// An upright clip fills an upright phone when that hides little of it. Anything else is shown whole.
export function clipFit(clip: { width: number | null; height: number | null }, screen: Size): "cover" | "contain" {
  if (!clip.width || !clip.height || screen.width <= 0 || screen.height <= 0) return "contain";
  const shape = clip.width / clip.height;
  const screenShape = screen.width / screen.height;
  const cropped = 1 - Math.min(shape / screenShape, screenShape / shape);
  const isUpright = shape < 1;
  return isUpright && cropped <= MOST_CROPPED ? "cover" : "contain";
}
