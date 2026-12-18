import { describe, expect, it } from "vitest";
import { containRect, dragPose, fling, glide, type Pose, poseCss, poseFor, progressSpeed, type Rect, spring, springProgress } from "../src/features/event-page/client/_flight";

const STAGE: Rect = { x: 0, y: 60, width: 400, height: 700 };

function visibleRect(photo: Rect, pose: Pose): Rect {
  const width = (photo.width - 2 * pose.insetX) * pose.scale;
  const height = (photo.height - 2 * pose.insetY) * pose.scale;
  const centreX = photo.x + photo.width / 2 + pose.x;
  const centreY = photo.y + photo.height / 2 + pose.y;
  return { x: centreX - width / 2, y: centreY - height / 2, width, height };
}

function easingPoints(easing: string): number[] {
  return easing.slice("linear(".length, -1).split(", ").map(Number);
}

describe("containRect", () => {
  it("fits a wide photo to the stage width, centred", () => {
    expect(containRect(2, STAGE)).toEqual({ x: 0, y: 310, width: 400, height: 200 });
  });

  it("fits a tall photo to the stage height, centred", () => {
    expect(containRect(0.5, STAGE)).toEqual({ x: 25, y: 60, width: 350, height: 700 });
  });
});

describe("poseFor", () => {
  it("shows exactly the square tile when flying a wide photo into it", () => {
    const photo = containRect(2, STAGE);
    const tile = { x: 130, y: 500, width: 120, height: 120 };
    const pose = poseFor(photo, tile);
    expect(pose.insetY).toBeCloseTo(0);
    expect(pose.insetX).toBeGreaterThan(0);
    const shown = visibleRect(photo, pose);
    for (const key of ["x", "y", "width", "height"] as const) expect(shown[key]).toBeCloseTo(tile[key]);
  });

  it("leaves the photo in place when the target is the photo itself", () => {
    const photo = containRect(0.75, STAGE);
    expect(poseFor(photo, photo)).toEqual({ x: 0, y: 0, scale: 1, insetX: 0, insetY: 0 });
  });
});

it("keeps the grabbed point under the finger while the photo shrinks", () => {
  const photo = containRect(1, STAGE);
  const grab = { x: 300, y: 250 };
  const moved = { x: -40, y: 160 };
  const pose = dragPose(photo, grab, moved, 0.8);
  const centreX = photo.x + photo.width / 2 + pose.x;
  const centreY = photo.y + photo.height / 2 + pose.y;
  const grabbedX = centreX + (grab.x - (photo.x + photo.width / 2)) * pose.scale;
  const grabbedY = centreY + (grab.y - (photo.y + photo.height / 2)) * pose.scale;
  expect(grabbedX).toBeCloseTo(grab.x + moved.x);
  expect(grabbedY).toBeCloseTo(grab.y + moved.y);
});

it("writes a pose as a CSS transform and clip", () => {
  expect(poseCss({ x: 10, y: -20, scale: 0.5, insetX: 30, insetY: 0 })).toEqual({
    transform: "translate(10px, -20px) scale(0.5)",
    clipPath: "inset(0px 30px)",
  });
});

describe("spring", () => {
  it("eases from 0 to 1 in about half a second without a visible bounce", () => {
    const { easing, durationMs } = spring(0);
    const points = easingPoints(easing);
    expect(easing.startsWith("linear(0, ")).toBe(true);
    expect(points.at(-1)).toBe(1);
    expect(durationMs).toBeGreaterThan(350);
    expect(durationMs).toBeLessThan(700);
    expect(Math.max(...points)).toBeLessThan(1.01);
  });

  it("starts moving at the speed it is handed", () => {
    expect(springProgress(3, 0)).toBe(0);
    expect(springProgress(3, 1) / 0.001).toBeCloseTo(3, 0);
    expect(springProgress(0, 1) / 0.001).toBeCloseTo(0, 0);
  });

  it("covers more ground early when flung toward the target", () => {
    const resting = easingPoints(spring(0).easing);
    const flung = easingPoints(spring(5).easing);
    expect(flung[5]!).toBeGreaterThan(resting[5]!);
  });

  it("caps how fast a fling can start it", () => {
    expect(spring(1000)).toEqual(spring(8));
    expect(spring(-1000)).toEqual(spring(-8));
  });
});

describe("glide", () => {
  const points = (easing: string) => easing.slice("linear(".length, -1).split(", ").map(Number);

  it("starts at the speed it is handed and only ever slows down", () => {
    const { easing, durationMs } = glide(4);
    const steps = points(easing);
    const stepMs = durationMs / (steps.length - 1);
    expect(steps[1]! / (stepMs / 1000)).toBeCloseTo(4, 0);
    const gains = steps.slice(1).map((at, i) => at - steps[i]!);
    for (let i = 1; i < gains.length - 1; i++) expect(gains[i]!).toBeLessThanOrEqual(gains[i - 1]! + 0.0002);
    expect(steps.at(-1)).toBe(1);
  });

  it("stops sooner the faster it covers its path", () => {
    expect(glide(4).durationMs).toBe(1554);
    expect(glide(8).durationMs).toBe(777);
  });
});

describe("fling", () => {
  it("measures the speed over the last 100 ms of the drag", () => {
    const samples = [
      { x: 0, y: 0, t: 0 },
      { x: 0, y: 0, t: 200 },
      { x: 0, y: 50, t: 250 },
      { x: 20, y: 100, t: 300 },
    ];
    expect(fling(samples)).toEqual({ x: 200, y: 1000 });
  });

  it("is still when there is nothing to measure", () => {
    expect(fling([])).toEqual({ x: 0, y: 0 });
    expect(fling([{ x: 5, y: 5, t: 10 }])).toEqual({ x: 0, y: 0 });
  });
});

describe("progressSpeed", () => {
  it("turns a fling along the path into flight lengths per second", () => {
    expect(progressSpeed({ x: 0, y: 1000 }, { x: 0, y: 0 }, { x: 0, y: 500 })).toBe(2);
    expect(progressSpeed({ x: 1000, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 500 })).toBe(0);
    expect(progressSpeed({ x: 0, y: -500 }, { x: 0, y: 0 }, { x: 0, y: 500 })).toBe(-1);
  });

  it("is zero when there is nowhere to go", () => {
    expect(progressSpeed({ x: 0, y: 1000 }, { x: 3, y: 3 }, { x: 3, y: 3.5 })).toBe(0);
  });
});
