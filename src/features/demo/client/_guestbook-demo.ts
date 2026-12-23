type Offset = { x: number; y: number };
type Edges = { left: number; top: number; right: number; bottom: number };

function between(value: number, least: number, most: number): number {
  return Math.min(Math.max(value, least), most);
}

// Where a note ends up when dragged by `by`, never past the edges of the desk.
export function dragged(from: Offset, by: Offset, card: Edges, desk: Edges): Offset {
  return {
    x: between(from.x + by.x, from.x + desk.left - card.left, from.x + desk.right - card.right),
    y: between(from.y + by.y, from.y + desk.top - card.top, from.y + desk.bottom - card.bottom),
  };
}

// The message is shorter than a minute.
export function heardSoFar(seconds: number, length: number) {
  return { time: `0:${String(seconds).padStart(2, "0")}`, share: seconds / length, spoken: `${seconds} of ${length} seconds` };
}
