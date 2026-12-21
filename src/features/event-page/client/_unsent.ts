// Reads back a photo saved on the phone before it was sent. Stored copies that don't match today's shape are dropped,
// so the photo is prepared again from its file instead of breaking the upload.
import type { Prepared } from "./_prepare";

export const UNSENT_VERSION = 1;

// `photoId` is set once the photo is in the event and only its original still has to go.
export type UnsentEntry = { id: number | string; token: string; file: File; album: string; sharesLocation: boolean; prepared: Prepared | null; photoId: string | null };

const PHOTO_ID_PATTERN = /^[0-9a-f-]{36}$/;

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

export function parseUnsent(stored: unknown): UnsentEntry | null {
  if (!isFields(stored)) return null;
  const { id, token, file, album, photoId } = stored;
  const hasId = typeof id === "number" || typeof id === "string";
  const isEntry = hasId && typeof token === "string" && file instanceof File;
  if (!isEntry) return null;
  const isCurrent = stored.v === UNSENT_VERSION;
  const isPhotoId = typeof photoId === "string" && PHOTO_ID_PATTERN.test(photoId);
  return {
    id,
    token,
    file,
    album: typeof album === "string" ? album : "",
    sharesLocation: stored.sharesLocation === true,
    prepared: isCurrent ? parsePrepared(stored.prepared) : null,
    photoId: isPhotoId ? photoId : null,
  };
}
