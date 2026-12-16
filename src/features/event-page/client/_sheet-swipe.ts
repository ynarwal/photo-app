const SWIPE_CLOSE_PX = 60;

export function dragOffset(dy: number): number {
  return dy > 0 ? dy : 0;
}

export function shouldCloseSheet(dy: number, isCancelled: boolean): boolean {
  return !isCancelled && dy > SWIPE_CLOSE_PX;
}
