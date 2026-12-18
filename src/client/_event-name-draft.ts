export type EventNameDraft = { name: string; savedAt: number; wasOffered: boolean };

export const DRAFT_LIFETIME_MS = 60 * 60 * 1000;
const HALF_A_CHARACTER = /[\uD800-\uDBFF]$/;

export function parseEventName(typed: string, maxLength: number): string | null {
  const name = typed.trim().slice(0, maxLength).replace(HALF_A_CHARACTER, "").trim();
  return name === "" ? null : name;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseDraft(stored: string | null, maxLength: number, now: number): EventNameDraft | null {
  const value = parseJson(stored ?? "");
  const isDraft = typeof value === "object" && value !== null && "name" in value && "savedAt" in value && "wasOffered" in value;
  if (!isDraft || typeof value.name !== "string" || typeof value.savedAt !== "number") return null;
  const age = now - value.savedAt;
  const isFresh = age >= 0 && age < DRAFT_LIFETIME_MS;
  const name = parseEventName(value.name, maxLength);
  if (!isFresh || name === null) return null;
  return { name, savedAt: value.savedAt, wasOffered: value.wasOffered === true };
}
