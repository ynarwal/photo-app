import { describe, expect, it } from "vitest";
import { closesOnRelease, pullLook, startsPull } from "../src/features/event-page/client/_pull-down";

describe("pulling a photo or video down", () => {
  it("starts on a downward pull, not on a tap, an upward swipe or a sideways swipe that drifts down", () => {
    expect(startsPull({ x: 5, y: 40 })).toBe(true);
    expect(startsPull({ x: 0, y: 8 })).toBe(false);
    expect(startsPull({ x: 0, y: -200 })).toBe(false);
    expect(startsPull({ x: 80, y: 60 })).toBe(false);
    expect(startsPull({ x: -80, y: 60 })).toBe(false);
  });

  it("closes when pulled far enough or flicked down", () => {
    expect(closesOnRelease({ pulledBy: 120, speed: 0 })).toBe(true);
    expect(closesOnRelease({ pulledBy: 30, speed: 900 })).toBe(true);
  });

  it("springs back after a short pull, or when the finger was on its way up again", () => {
    expect(closesOnRelease({ pulledBy: 119, speed: 100 })).toBe(false);
    expect(closesOnRelease({ pulledBy: 200, speed: -900 })).toBe(false);
  });

  it("shrinks the picture and fades the backdrop with the distance, but never to nothing", () => {
    expect(pullLook({ x: 0, y: 0 }, 800)).toEqual({ scale: 1, fade: 1 });
    const half = pullLook({ x: 0, y: 180 }, 800);
    expect(half.scale).toBeCloseTo(0.91);
    expect(half.fade).toBeCloseTo(0.5);
    expect(pullLook({ x: 0, y: 5000 }, 800)).toEqual({ scale: 0.6, fade: 0.2 });
    expect(pullLook({ x: 0, y: -50 }, 800).scale).toBe(1);
  });
});
