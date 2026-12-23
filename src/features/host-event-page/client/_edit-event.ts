export type Box = { left: number; top: number; right: number; bottom: number };

export function staysOpen(action: string): boolean {
  return /\/(challenges|invites|invite-only|password)(\/|$)/.test(new URL(action).pathname);
}

export function leavesEvent(action: string): boolean {
  return /\/(revoke|delete|upgrade|use-prepaid)$/.test(new URL(action).pathname);
}

export function isSeenAtOnce(action: string): boolean {
  return /\/(details|welcome|wrapper|logo|challenges)(\/|$)/.test(new URL(action).pathname);
}

export function outlineBox(pieces: Box[], header: Box, { gap, rowEnd }: { gap: number; rowEnd: number | null }): Box | null {
  const shown = pieces.filter((piece) => piece.right > piece.left && piece.bottom > piece.top);
  if (shown.length === 0) return null;
  const right = rowEnd ?? Math.max(...shown.map((piece) => piece.right));
  return {
    left: Math.max(Math.min(...shown.map((piece) => piece.left)) - gap, header.left) - header.left,
    top: Math.max(Math.min(...shown.map((piece) => piece.top)) - gap, header.top) - header.top,
    right: Math.min(right + gap, header.right) - header.left,
    bottom: Math.min(Math.max(...shown.map((piece) => piece.bottom)) + gap, header.bottom) - header.top,
  };
}
