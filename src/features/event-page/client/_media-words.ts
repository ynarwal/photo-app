import { spokenClipLength } from "../../../core/clip-words";

export type Kind = "photo" | "video";

export const ANNOUNCE_WAIT_MS = 500;

export function kindOf({ dataset }: { dataset: { clip?: string } }): Kind {
  return dataset.clip === undefined ? "photo" : "video";
}

export function announcement({ name, clipMs, place, total }: { name: string; clipMs: number | null; place: number; total: number }): string {
  const by = clipMs === null ? `Photo by ${name}` : `Video by ${name}, ${spokenClipLength(clipMs)}`;
  return place > 0 ? `${by}, ${place} of ${total}` : by;
}

export function deleteQuestion(kind: Kind, isHost: boolean): string {
  return isHost ? `Delete this ${kind} for everyone? This can’t be undone.` : `Delete your ${kind}? This can’t be undone.`;
}

export function deletedNotice(kind: Kind): string {
  return kind === "photo" ? "Photo deleted" : "Video deleted";
}

export function goneNotice(kind: Kind): string {
  return `This ${kind} has been deleted.`;
}

// A guest is refused, not told, when their own photo no longer exists.
export function mayBeGone(status: number): boolean {
  return status === 403 || status === 404;
}
