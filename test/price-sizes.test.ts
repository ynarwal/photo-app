import { describe, expect, it } from "vitest";
import { draggedTo, glideAt, moveDrag, positionAtScroll, readoutAt, settleAfterDrag, startDrag, startGlide, type Drag } from "../src/features/plans/client/_price-sizes";

const LAST = 5;
const STEP = 100;

function dragged(from: number, moves: [x: number, time: number][]): Drag {
  return moves.reduce((drag, [x, time]) => moveDrag(drag, x, time), startDrag(0, 0, from));
}

function letGo(drag: Drag, releasedAt: number): number {
  return settleAfterDrag(drag, draggedTo(drag, STEP, LAST), releasedAt, LAST);
}

describe("the position of the cards' scroll", () => {
  it("runs from the first size to the last, and never past them", () => {
    expect([-20, 0, 50, 100, 250, 500, 540].map((left) => positionAtScroll(left, STEP, LAST))).toEqual([0, 0, 0.5, 1, 2.5, 5, 5]);
  });

  it("is on a size when the browser stops a pixel away from it", () => {
    expect(positionAtScroll(199, STEP, LAST)).toBe(2);
    expect(positionAtScroll(201, STEP, LAST)).toBe(2);
    expect(positionAtScroll(195, STEP, LAST)).toBe(1.95);
  });
});

describe("dragging the photos", () => {
  it("does nothing until the pointer has moved a little", () => {
    expect(dragged(1, [[5, 10]]).hasMoved).toBe(false);
    expect(dragged(1, [[-6, 10]]).hasMoved).toBe(true);
    expect(dragged(1, [[-10, 10], [0, 20]]).hasMoved).toBe(true);
  });

  it("goes up the sizes to the left and down to the right, stopping at the ends", () => {
    expect(draggedTo(dragged(1, [[-150, 100]]), STEP, LAST)).toBe(2.5);
    expect(draggedTo(dragged(1, [[50, 100]]), STEP, LAST)).toBe(0.5);
    expect(draggedTo(dragged(1, [[900, 100]]), STEP, LAST)).toBe(0);
    expect(draggedTo(dragged(1, [[-900, 100]]), STEP, LAST)).toBe(5);
  });

  it("lands on the nearest size when let go", () => {
    expect(letGo(dragged(1, [[-40, 400], [-41, 440]]), 441)).toBe(1);
    expect(letGo(dragged(1, [[-60, 400], [-61, 440]]), 441)).toBe(2);
    expect(letGo(dragged(1, [[-260, 400], [-261, 440]]), 441)).toBe(4);
  });

  it("moves one size on after a quick flick, either way", () => {
    expect(letGo(dragged(2, [[-10, 16], [-30, 32]]), 33)).toBe(3);
    expect(letGo(dragged(2, [[10, 16], [30, 32]]), 33)).toBe(1);
  });

  it("doesn't add a flick to a drag that already changed the size, or go past the ends", () => {
    expect(letGo(dragged(2, [[-40, 16], [-80, 32]]), 33)).toBe(3);
    expect(letGo(dragged(0, [[10, 16], [30, 32]]), 33)).toBe(0);
    expect(letGo(dragged(LAST, [[-10, 16], [-30, 32]]), 33)).toBe(LAST);
  });

  it("isn't a flick once the pointer has been held still", () => {
    expect(letGo(dragged(2, [[-10, 16], [-30, 32]]), 200)).toBe(2);
  });
});

describe("gliding to a size", () => {
  it("starts where it is, slows down and ends exactly on the size, taking longer to go further", () => {
    const glide = startGlide(0.3, 5, 1000);
    expect(glideAt(glide, 1000)).toEqual({ position: 0.3, isDone: false });
    const halfway = glideAt(glide, 1000 + glide.ms / 2).position;
    expect(halfway).toBeGreaterThan(2.65);
    expect(halfway).toBeLessThan(5);
    expect(glideAt(glide, 1000 + glide.ms)).toEqual({ position: 5, isDone: true });
    expect(glideAt(glide, 9000)).toEqual({ position: 5, isDone: true });
    expect(startGlide(0, 1, 0).ms).toBeLessThan(startGlide(0, 5, 0).ms);
  });

  it("doesn't step back when a frame's time is from before the glide began", () => {
    expect(glideAt(startGlide(2, 3, 1000), 995)).toEqual({ position: 2, isDone: false });
  });
});

describe("the price for a position", () => {
  it("shows one size's price in full when on it", () => {
    expect(readoutAt(2, 2)).toEqual({ isShown: true, opacity: 1, slide: 0 });
    expect(readoutAt(3, 2)).toEqual({ isShown: false, opacity: 0, slide: 72 });
    expect(readoutAt(0, 2)).toEqual({ isShown: false, opacity: 0, slide: -72 });
  });

  it("slides and fades the nearest one, and never shows two at once", () => {
    expect(readoutAt(2, 2.25)).toEqual({ isShown: true, opacity: 0.5, slide: -18 });
    for (let position = 0; position <= LAST; position += 0.05) {
      const shown = Array.from({ length: LAST + 1 }, (_, size) => readoutAt(size, position)).filter(({ isShown }) => isShown);
      expect(shown.length, `at ${position}`).toBeLessThanOrEqual(1);
    }
  });
});
