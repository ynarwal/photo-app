import { describe, expect, it } from "vitest";
import { type Moment, stripStep } from "../src/features/event-page/client/_strip";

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
