// What the "Photos I'm in" tab decides: whether a selfie will do, what counts as found, where a found photo goes, and what is left to check.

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

// What this phone keeps for one event: the guest's own face numbers, the photos checked and the ones that matched. Never the selfie, never anyone else's face.
export type SavedCheck = { face: Float32Array; checked: string[]; found: string[] };

export const STORE_PREFIX = "photos-im-in-";

// Each event has its own database, so one event's data can't be read in another.
export function storeName(eventId: number): string {
  return `${STORE_PREFIX}${eventId}`;
}

// Null when nothing is saved, or when what is saved isn't a check this code wrote.
export function parseSaved(value: unknown): SavedCheck | null {
  const hasFields = typeof value === "object" && value !== null && "face" in value && "checked" in value && "found" in value;
  if (!hasFields) return null;
  const { face, checked, found } = value;
  const isIdList = (list: unknown): list is string[] => Array.isArray(list) && list.every((id) => typeof id === "string");
  const isFace = face instanceof Float32Array && face.length > 0;
  if (!isFace || !isIdList(checked) || !isIdList(found)) return null;
  return { face, checked, found };
}

// Where a saved check stands against the photos this person can see now, newest first.
// Photos deleted or hidden since drop out, and only photos not checked yet are left to check.
export function resumeCheck(saved: Pick<SavedCheck, "checked" | "found">, visible: readonly string[]): { checked: string[]; found: string[]; toCheck: string[] } {
  const checked = new Set(saved.checked);
  const found = new Set(saved.found);
  return {
    checked: visible.filter((id) => checked.has(id)),
    found: visible.filter((id) => checked.has(id) && found.has(id)),
    toCheck: visible.filter((id) => !checked.has(id)),
  };
}

// Photos are found out of order, so each goes before the first shown photo that comes after it in the event's order. Null means at the end.
export function placeBefore(order: readonly string[], shown: readonly string[], id: string): string | null {
  const place = order.indexOf(id);
  return shown.find((other) => order.indexOf(other) > place) ?? null;
}
