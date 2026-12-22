// Which picked files are videos, and why one can't be shared before anything is sent.

type PickedFile = { name: string; type: string; size: number };
type ClipRules = { isAllowed: boolean; maxBytes: number };

export type ClipType = "video/mp4" | "video/quicktime" | "video/webm" | "video/3gpp";

export const CLIP_MAX_SECONDS = 30;
// Phones stop recording a few frames late, so a 30 second clip is often a little longer.
export const CLIP_MAX_MS = CLIP_MAX_SECONDS * 1000 + 500;

const TYPES: Record<string, ClipType> = {
  "video/mp4": "video/mp4",
  "video/x-m4v": "video/mp4",
  "video/quicktime": "video/quicktime",
  "video/webm": "video/webm",
  "video/3gpp": "video/3gpp",
};
const TYPES_BY_EXTENSION: Record<string, ClipType> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  qt: "video/quicktime",
  webm: "video/webm",
  "3gp": "video/3gpp",
};
const TRIM_IT = "Trim it in your photos app and add it again.";

function typeByExtension(name: string): ClipType | null {
  const extension = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
  return TYPES_BY_EXTENSION[extension] ?? null;
}

// Some phones hand over a file with no type, or a type that says nothing. Then its name decides.
function namedType(type: string): string {
  const named = type.toLowerCase().split(";")[0]?.trim() ?? "";
  return named === "application/octet-stream" ? "" : named;
}

export function isVideo({ name, type }: Pick<PickedFile, "name" | "type">): boolean {
  const named = namedType(type);
  return named === "" ? typeByExtension(name) !== null : named.startsWith("video/");
}

export function clipType({ name, type }: Pick<PickedFile, "name" | "type">): ClipType | null {
  const named = namedType(type);
  return named === "" ? typeByExtension(name) : (TYPES[named] ?? null);
}

export function cantReadClipMessage(name: string): string {
  return `${name} can’t be opened as a video. Try again from your phone’s camera roll.`;
}

export function clipRefusal(file: PickedFile, { isAllowed, maxBytes }: ClipRules): string | null {
  if (!isAllowed) return "Videos can’t be added to this event, only photos.";
  if (clipType(file) === null) return `${file.name} is a kind of video that can’t be shared. Try an MP4 or MOV.`;
  if (file.size === 0) return cantReadClipMessage(file.name);
  if (file.size > maxBytes) return `Videos can be up to ${Math.floor(maxBytes / 1024 / 1024)} MB. ${TRIM_IT}`;
  return null;
}

export function lengthRefusal(durationMs: number): string | null {
  return durationMs > CLIP_MAX_MS ? `Videos can be up to ${CLIP_MAX_SECONDS} seconds. ${TRIM_IT}` : null;
}

export function pickerAccept(source: "camera" | "gallery", takesClips: boolean): string {
  return source === "gallery" && takesClips ? "image/*,video/*" : "image/*";
}
