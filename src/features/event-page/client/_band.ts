const COMPACT_AFTER_PX = 80;
const FULL_BEFORE_PX = 8;

export type Band = { isCompact: boolean; scrolledPx: number; isShortScreen: boolean };

export function isBandCompact({ isCompact, scrolledPx, isShortScreen }: Band): boolean {
  if (isShortScreen) return false;
  return isCompact ? scrolledPx >= FULL_BEFORE_PX : scrolledPx > COMPACT_AFTER_PX;
}
