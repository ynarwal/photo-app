export type Box = { left: number; top: number; right: number; bottom: number };

export function isOutside({ left, top, right, bottom }: Box, tap: { x: number; y: number }): boolean {
  return tap.x < left || tap.x > right || tap.y < top || tap.y > bottom;
}
