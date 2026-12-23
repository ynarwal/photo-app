export type KeyPress = { key: string; isTyping: boolean; isSheetOpen: boolean };
export type KeyResult = { step: -1 | 0 | 1; isBarShown: boolean };

export type BarUse = { isZoomed: boolean; isWide: boolean; isHovered: boolean; hasFocus: boolean; isSheetOpen: boolean; isCommentsOpen: boolean };

export function keyResult({ key, isTyping, isSheetOpen }: KeyPress): KeyResult {
  const isBarShown = key !== "Escape";
  const canStep = !isTyping && !isSheetOpen;
  if (canStep && key === "ArrowRight") return { step: 1, isBarShown };
  if (canStep && key === "ArrowLeft") return { step: -1, isBarShown };
  return { step: 0, isBarShown };
}

export function stopsScroll({ step }: KeyResult, hasModifier: boolean): boolean {
  return step !== 0 && !hasModifier;
}

// Only a zoomed photo on a phone lies under the bar, so only there does the bar make way for it.
export function mayHideBar({ isZoomed, isWide, isHovered, hasFocus, isSheetOpen, isCommentsOpen }: BarUse): boolean {
  const isInUse = isHovered || hasFocus || isSheetOpen || isCommentsOpen;
  return isZoomed && !isWide && !isInUse;
}
