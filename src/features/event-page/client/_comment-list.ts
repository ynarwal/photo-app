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

export function withoutComment<T extends { id: number | string }>(comments: T[], id: T["id"]): T[] {
  return comments.filter((comment) => comment.id !== id);
}
