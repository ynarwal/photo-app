// Reads back a photo or video saved on the phone before it was sent. Stored copies that don't match today's shape are dropped,
// so the photo is prepared again from its file instead of breaking the upload.
import type { ShownClip } from "./_clip-lane";
import type { Prepared } from "./_prepare";

export const UNSENT_VERSION = 1;

export type UnsentEntry = { id: number | string; token: string; file: File; album: string; sharesLocation: boolean; prepared: Prepared | null; clip?: StoredClip };
export type StoredClip = { checked: ShownClip; copy: Blob | null };

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null;
}

function isSize(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function parsePrepared(value: unknown): Prepared | null {
  if (!isFields(value)) return null;
  const { original, originalName, thumb, display, width, height } = value;
  const hasCopies = original instanceof Blob && thumb instanceof Blob && display instanceof Blob;
  if (!hasCopies || typeof originalName !== "string") return null;
  if (!isSize(width) || !isSize(height)) return null;
  return { original, originalName, thumb, display, width, height };
}

function parseDetails(value: unknown): ShownClip["details"] {
  if (!isFields(value)) return { takenAt: null, location: null };
  const { takenAt, location: place } = value;
  const { latitude, longitude } = isFields(place) ? place : {};
  const isPlace = typeof latitude === "number" && typeof longitude === "number";
  return { takenAt: typeof takenAt === "number" ? takenAt : null, location: isPlace ? { latitude, longitude } : null };
}

function parseClip(value: unknown): StoredClip | null {
  if (!isFields(value) || !isFields(value.checked)) return null;
  const { copy, checked } = value;
  const { durationMs, width, height, still } = checked;
  if (!isFields(still) || !isSize(durationMs) || !isSize(width) || !isSize(height)) return null;
  const { thumb, display } = still;
  if (!(thumb instanceof Blob) || !(display instanceof Blob)) return null;
  return { checked: { durationMs, width, height, still: { thumb, display }, details: parseDetails(checked.details) }, copy: copy instanceof Blob ? copy : null };
}

export function parseUnsent(stored: unknown): UnsentEntry | null {
  if (!isFields(stored)) return null;
  const { id, token, file, album } = stored;
  const hasId = typeof id === "number" || typeof id === "string";
  const isEntry = hasId && typeof token === "string" && file instanceof File;
  if (!isEntry) return null;
  const isCurrent = stored.v === UNSENT_VERSION;
  const clip = isCurrent ? parseClip(stored.clip) : null;
  return {
    id,
    token,
    file,
    album: typeof album === "string" ? album : "",
    sharesLocation: stored.sharesLocation === true,
    prepared: isCurrent ? parsePrepared(stored.prepared) : null,
    ...(clip ? { clip } : {}),
  };
}
