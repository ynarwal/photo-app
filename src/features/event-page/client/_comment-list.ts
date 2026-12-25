export function saysLoadFailed({ isAskedFor, hasSaidSo }: { isAskedFor: boolean; hasSaidSo: boolean }): boolean {
  return isAskedFor || !hasSaidSo;
}

// The server may have read the list before a comment posted meanwhile was saved, so add the ones it missed.
export function withPosted<T extends { id: number | string }>(loaded: T[], posted: T[]): T[] {
  const loadedIds = new Set(loaded.map((comment) => comment.id));
  return [...loaded, ...posted.filter((comment) => !loadedIds.has(comment.id))];
}

// The server's own words when it turned the comment away on purpose, such as the hourly limit; otherwise the fallback.
export function postFailureMessage(status: number | null, serverText: string, fallback: string): string {
  const isRefused = status === 403 || status === 429;
  const hasWords = serverText.trim() !== "" && !serverText.trimStart().startsWith("<");
  return isRefused && hasWords ? serverText.trim() : fallback;
}

// Only the server's by_host marks the host, so a guest who types "Host" as their name still reads as a guest. The host's own "Host" name would only repeat the tag.
export function commentAuthor(comment: { guest_name: string; by_host?: boolean }): { name: string; hasHostTag: boolean } {
  const hasHostTag = comment.by_host === true;
  const isOnlyHost = hasHostTag && comment.guest_name.trim().toLowerCase() === "host";
  return { name: isOnlyHost ? "" : comment.guest_name, hasHostTag };
}

export function withoutComment<T extends { id: number | string }>(comments: T[], id: T["id"]): T[] {
  return comments.filter((comment) => comment.id !== id);
}
