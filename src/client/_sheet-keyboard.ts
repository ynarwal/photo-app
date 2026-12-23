import { keyboardOffset } from "../core/comment-format";

const ZOOM_TOLERANCE = 0.01;

export type VisibleArea = { height: number; offsetTop: number; scale: number };
export type SheetRoom = { keyboard: number; visibleHeight: number };

// Null means no keyboard is open, so sheets keep their normal place and height.
export function sheetRoom(layoutHeight: number, visible: VisibleArea): SheetRoom | null {
  const isPinchZoomed = Math.abs(visible.scale - 1) > ZOOM_TOLERANCE;
  const visibleHeight = Math.round(visible.height);
  const isKeyboardOpen = visibleHeight < layoutHeight;
  if (isPinchZoomed || !isKeyboardOpen) return null;
  return { keyboard: keyboardOffset(layoutHeight, visible), visibleHeight };
}
