export type Box = { left: number; top: number; right: number; bottom: number };

type SaveEnd = { isSaved: boolean; isSheetOpen: boolean; isInList: boolean; staysOpen: boolean; hasDrafts: boolean };

export function staysOpen(action: string): boolean {
  return /\/(challenges|invites|invite-only|password)(\/|$)/.test(new URL(action).pathname);
}

export function leavesEvent(action: string): boolean {
  return /\/(revoke|delete|upgrade|use-prepaid)$/.test(new URL(action).pathname);
}

export function isSeenAtOnce(action: string): boolean {
  return /\/(details|welcome|challenges)(\/|$)/.test(new URL(action).pathname);
}

// A closed sheet, or a switch in the list, has no room for the words, so they go in a toast.
export function afterSave({ isSaved, isSheetOpen, isInList, staysOpen, hasDrafts }: SaveEnd): "say-in-sheet" | "say-in-toast" | "stay-open" | "close-sheet" {
  if (!isSaved) return isSheetOpen && !isInList ? "say-in-sheet" : "say-in-toast";
  return isInList || staysOpen || hasDrafts ? "stay-open" : "close-sheet";
}

// Several saves are answered together and one message shows at a time, so a success must not replace a failure nobody has read.
export function failuresLast<R extends { message: string | null }>(results: readonly R[]): R[] {
  return [...results.filter(({ message }) => message === null), ...results.filter(({ message }) => message !== null)];
}

type Leaving = { hasFailed: boolean; hasOpenSheet: boolean; hasSaved: boolean; isUploading: boolean };

export function afterDone({ hasFailed, hasOpenSheet, hasSaved, isUploading }: Leaving): "stay" | "reload" | "close" {
  if (hasFailed || hasOpenSheet) return "stay";
  return hasSaved && !isUploading ? "reload" : "close";
}

// A note or challenge added elsewhere is not on a page that was opened before, so its pencil becomes a row above the photos.
export function spotOnPage(wanted: string, isCoveredPartHere: boolean): string {
  return wanted === "part" && !isCoveredPartHere ? "gap" : wanted;
}

export type OutlineGaps = { above: number; left: number; right: number; edge: number };

export function outlineBox(pieces: Box[], header: Box, { gaps, rowEnd }: { gaps: OutlineGaps; rowEnd: number | null }): Box | null {
  const shown = pieces.filter((piece) => piece.right > piece.left && piece.bottom > piece.top);
  if (shown.length === 0) return null;
  const right = rowEnd ?? Math.max(...shown.map((piece) => piece.right));
  return {
    left: Math.max(Math.min(...shown.map((piece) => piece.left)) - gaps.left, header.left + gaps.edge) - header.left,
    top: Math.max(Math.min(...shown.map((piece) => piece.top)) - gaps.above, header.top) - header.top,
    right: Math.min(right + gaps.right, header.right - gaps.edge) - header.left,
    bottom: Math.min(Math.max(...shown.map((piece) => piece.bottom)) + gaps.above, header.bottom) - header.top,
  };
}
