// What the "Photos I'm in" tab decides: whether a selfie will do, what counts as found, and where a found photo goes.

import { MATCH_SCORE } from "./_matcher";

// Null when the selfie holds exactly one face, otherwise what to tell the guest.
export function selfieProblem(faces: number): string | null {
  if (faces === 0) return "No face found. Try again with more light.";
  if (faces > 1) return `Found ${faces} faces. Take one with only you in it.`;
  return null;
}

export function isFound(score: number): boolean {
  return score >= MATCH_SCORE;
}

export function progressText(checked: number, total: number): string {
  if (total === 0) return "This event has no photos yet.";
  return `Checked ${checked} of ${total}`;
}

// Photos are found out of order, so each goes before the first shown photo that comes after it in the event's order. Null means at the end.
export function placeBefore(order: readonly string[], shown: readonly string[], id: string): string | null {
  const place = order.indexOf(id);
  return shown.find((other) => order.indexOf(other) > place) ?? null;
}
