export const ANNOUNCE_WAIT_MS = 500;
export const DELETED_NOTICE = "Photo deleted";
export const GONE_NOTICE = "This photo has been deleted.";

export function announcement({ name, place, total }: { name: string; place: number; total: number }): string {
  const by = `Photo by ${name}`;
  return place > 0 ? `${by}, ${place} of ${total}` : by;
}

export function deleteQuestion(isHost: boolean): string {
  return isHost ? "Delete this photo for everyone? This can’t be undone." : "Delete your photo? This can’t be undone.";
}

// A guest is refused, not told, when their own photo no longer exists.
export function mayBeGone(status: number): boolean {
  return status === 403 || status === 404;
}
