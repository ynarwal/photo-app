import { beforeAll, describe, expect, it } from "vitest";

type GridKeys = typeof import("../src/features/event-page/client/_grid-keys");
type Rect = import("../src/features/event-page/client/_grid-keys").TileRect;

let tileInDirection: GridKeys["tileInDirection"];
let isGridKey: GridKeys["isGridKey"];

beforeAll(async () => {
  ({ tileInDirection, isGridKey } = await import("../src/features/event-page/client/_grid-keys"));
});

function grid(count: number, columns: number): Rect[] {
  return Array.from({ length: count }, (_, i) => ({ left: (i % columns) * 100, top: Math.floor(i / columns) * 100, width: 90, height: 90 }));
}

function move(rects: Rect[], index: number, key: Parameters<GridKeys["tileInDirection"]>[2]): number | null {
  const rect = rects[index];
  if (!rect) throw new Error(`no tile ${index}`);
  return tileInDirection(rects, { index, rect }, key);
}

describe("isGridKey", () => {
  it("accepts the six grid keys and nothing else", () => {
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"]) expect(isGridKey(key)).toBe(true);
    for (const key of ["Enter", "PageDown", "PageUp", "a", ""]) expect(isGridKey(key)).toBe(false);
  });
});

describe("tileInDirection sideways", () => {
  const rects = grid(5, 3);

  it("moves right and left by one tile", () => {
    expect(move(rects, 1, "ArrowRight")).toBe(2);
    expect(move(rects, 1, "ArrowLeft")).toBe(0);
  });

  it("goes on to the next row at a row end, without wrapping at the grid ends", () => {
    expect(move(rects, 2, "ArrowRight")).toBe(3);
    expect(move(rects, 3, "ArrowLeft")).toBe(2);
    expect(move(rects, 4, "ArrowRight")).toBeNull();
    expect(move(rects, 0, "ArrowLeft")).toBeNull();
  });

  it("jumps to the first and last tile with Home and End", () => {
    expect(move(rects, 3, "Home")).toBe(0);
    expect(move(rects, 1, "End")).toBe(4);
    expect(move(rects, 0, "Home")).toBe(0);
    expect(move(rects, 4, "End")).toBe(4);
  });

  it("handles a grid of one tile", () => {
    const one = grid(1, 3);
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"] as const) expect(move(one, 0, key)).toBeNull();
    expect(move(one, 0, "Home")).toBe(0);
    expect(move(one, 0, "End")).toBe(0);
  });

  it("finds nothing in an empty grid", () => {
    const from = { index: -1, rect: { left: 0, top: 0, width: 1, height: 1 } };
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"] as const) expect(tileInDirection([], from, key)).toBeNull();
  });

  it("starts at the first tile when the current tile is not in the list", () => {
    const from = { index: -1, rect: { left: 0, top: 0, width: 90, height: 90 } };
    expect(tileInDirection(rects, from, "ArrowRight")).toBe(0);
    expect(tileInDirection(rects, from, "ArrowLeft")).toBeNull();
  });
});

describe("tileInDirection vertically", () => {
  const rects = grid(8, 3);

  it("moves down and up in the same column", () => {
    expect(move(rects, 1, "ArrowDown")).toBe(4);
    expect(move(rects, 4, "ArrowUp")).toBe(1);
    expect(move(rects, 0, "ArrowDown")).toBe(3);
    expect(move(rects, 6, "ArrowUp")).toBe(3);
  });

  it("finds nothing past the top or bottom row", () => {
    expect(move(rects, 1, "ArrowUp")).toBeNull();
    expect(move(rects, 7, "ArrowDown")).toBeNull();
    expect(move(rects, 6, "ArrowDown")).toBeNull();
  });

  it("picks the nearest tile of a partial last row", () => {
    expect(move(rects, 2, "ArrowDown")).toBe(5);
    const partial = grid(7, 3);
    expect(move(partial, 2, "ArrowDown")).toBe(5);
    expect(move(partial, 5, "ArrowDown")).toBe(6);
    expect(move(partial, 4, "ArrowDown")).toBe(6);
    expect(move(grid(4, 3), 2, "ArrowDown")).toBe(3);
  });

  it("picks the first tile when two are equally near", () => {
    const rows: Rect[] = [
      { left: 100, top: 0, width: 90, height: 90 },
      { left: 0, top: 100, width: 90, height: 90 },
      { left: 200, top: 100, width: 90, height: 90 },
    ];
    expect(move(rows, 0, "ArrowDown")).toBe(1);
    const [top, left, right] = rows;
    if (!top || !left || !right) throw new Error("rows");
    expect(move([top, right, left], 0, "ArrowDown")).toBe(1);
  });

  it("picks the nearer tile in the row below even when it comes later", () => {
    const rows: Rect[] = [
      { left: 100, top: 0, width: 90, height: 90 },
      { left: 0, top: 100, width: 90, height: 90 },
      { left: 90, top: 100, width: 90, height: 90 },
    ];
    expect(move(rows, 0, "ArrowDown")).toBe(2);
  });

  it("only looks at the nearest row, not rows further away", () => {
    const rows: Rect[] = [
      { left: 0, top: 0, width: 90, height: 90 },
      { left: 300, top: 100, width: 90, height: 90 },
      { left: 0, top: 200, width: 90, height: 90 },
    ];
    expect(move(rows, 0, "ArrowDown")).toBe(1);
    expect(move(rows, 2, "ArrowUp")).toBe(1);
  });

  it("treats tops within one pixel as the same row", () => {
    const rows: Rect[] = [
      { left: 0, top: 0, width: 90, height: 90 },
      { left: 100, top: 1, width: 90, height: 90 },
      { left: 0, top: 100, width: 90, height: 90 },
      { left: 100, top: 100.5, width: 90, height: 90 },
    ];
    expect(move(rows, 0, "ArrowDown")).toBe(2);
    expect(move(rows, 1, "ArrowDown")).toBe(3);
    expect(move(rows, 0, "ArrowUp")).toBeNull();
  });

  it("counts tiles more than one pixel below as another row", () => {
    const rows: Rect[] = [
      { left: 0, top: 0, width: 90, height: 90 },
      { left: 0, top: 1.5, width: 90, height: 90 },
    ];
    expect(move(rows, 0, "ArrowDown")).toBe(1);
    expect(move(rows, 1, "ArrowUp")).toBe(0);
  });

  it("groups tiles within one pixel of the nearest row", () => {
    const rows: Rect[] = [
      { left: 0, top: 0, width: 90, height: 90 },
      { left: 100, top: 100, width: 90, height: 90 },
      { left: 10, top: 100.5, width: 90, height: 90 },
      { left: 5, top: 101.5, width: 90, height: 90 },
    ];
    expect(move(rows, 0, "ArrowDown")).toBe(2);
  });
});
