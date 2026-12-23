import { describe, expect, it } from "vitest";
import { dragStart, dragStep, type Moment, stripStep } from "../src/client/_strip";

const WIDTH = 400;

// How far the strip has moved from the open photo, in photos.
function stepAfter(moved: number, moment: Moment, hasPrevious = true) {
  const start = hasPrevious ? WIDTH : 0;
  return stripStep({ scrollLeft: start + moved * WIDTH, width: WIDTH, hasPrevious }, moment);
}

describe("stripStep", () => {
  it.each<Moment>(["touched", "stopped"])("stays on the open photo when the strip hasn't moved (%s)", (moment) => {
    expect(stepAfter(0, moment)).toBe(0);
    expect(stepAfter(0, moment, false)).toBe(0);
  });

  it.each<Moment>(["touched", "stopped"])("moves one photo when the strip has arrived at the next one (%s)", (moment) => {
    expect(stepAfter(1, moment)).toBe(1);
    expect(stepAfter(-1, moment)).toBe(-1);
    expect(stepAfter(1, moment, false)).toBe(1);
  });

  it("lets a new touch finish a slide that is most of the way there", () => {
    expect(stepAfter(0.72, "touched")).toBe(1);
    expect(stepAfter(-0.72, "touched")).toBe(-1);
    expect(stepAfter(0.68, "touched")).toBe(0);
    expect(stepAfter(0.28, "touched")).toBe(0);
  });

  it("goes to the nearest photo once the strip has stopped", () => {
    expect(stepAfter(0.6, "stopped")).toBe(1);
    expect(stepAfter(0.4, "stopped")).toBe(0);
    expect(stepAfter(-0.6, "stopped")).toBe(-1);
  });

  it("does nothing before the viewer has a width", () => {
    expect(stripStep({ scrollLeft: 0, width: 0, hasPrevious: true }, "stopped")).toBe(0);
  });
});

describe("a swipe that starts on an arrow", () => {
  it("waits for a clear direction, then follows only a sideways one", () => {
    expect(dragStart({ x: 6, y: -4 })).toBe("undecided");
    expect(dragStart({ x: -20, y: 8 })).toBe("sideways");
    expect(dragStart({ x: 8, y: 20 })).toBe("other");
  });

  it("goes the way the finger went when it went far or fast", () => {
    expect(dragStep({ moved: -200, ms: 2_000, width: WIDTH })).toBe(1);
    expect(dragStep({ moved: 200, ms: 2_000, width: WIDTH })).toBe(-1);
    expect(dragStep({ moved: -60, ms: 100, width: WIDTH })).toBe(1);
  });

  it("slides back after a short, slow swipe", () => {
    expect(dragStep({ moved: -60, ms: 1_000, width: WIDTH })).toBe(0);
    expect(dragStep({ moved: 0, ms: 0, width: WIDTH })).toBe(0);
  });
});
