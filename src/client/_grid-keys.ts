export type GridKey = "ArrowRight" | "ArrowLeft" | "ArrowDown" | "ArrowUp" | "Home" | "End";

export type TileRect = { left: number; top: number; width: number; height: number };

export type FromTile = { index: number; rect: TileRect };

const SAME_ROW_PX = 1;

export function isGridKey(key: string): key is GridKey {
  return key === "ArrowRight" || key === "ArrowLeft" || key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End";
}

function indexOrNull(rects: TileRect[], index: number): number | null {
  return index >= 0 && index < rects.length ? index : null;
}

export function tileInDirection(rects: TileRect[], from: FromTile, key: GridKey): number | null {
  if (key === "ArrowRight") return indexOrNull(rects, from.index + 1);
  if (key === "ArrowLeft") return indexOrNull(rects, from.index - 1);
  if (key === "Home") return indexOrNull(rects, 0);
  if (key === "End") return indexOrNull(rects, rects.length - 1);
  const direction = key === "ArrowDown" ? 1 : -1;
  const tiles = rects.map((rect, index) => ({ index, rect, rowGap: (rect.top - from.rect.top) * direction }));
  const others = tiles.filter((t) => t.rowGap > SAME_ROW_PX);
  if (others.length === 0) return null;
  const nearestGap = Math.min(...others.map((t) => t.rowGap));
  const row = others.filter((t) => t.rowGap - nearestGap < SAME_ROW_PX);
  const distance = (t: { rect: TileRect }) => Math.abs(t.rect.left - from.rect.left);
  const nearest = row.sort((a, b) => distance(a) - distance(b))[0];
  return nearest ? nearest.index : null;
}
