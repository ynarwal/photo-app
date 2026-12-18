import { beforeAll, describe, expect, it } from "vitest";

type ZoomModule = typeof import("../src/features/event-page/client/_zoom");

let zoom: ZoomModule;

beforeAll(async () => {
  zoom = await import("../src/features/event-page/client/_zoom");
});

const STAGE = { width: 400, height: 800 };
const FRAME = { stage: STAGE, photo: STAGE };
const START = { distance: 100, scale: 1, x: 0, y: 0, mid: { x: 0, y: 0 } };

const CENTRE = { x: 0, y: 0 };
const WIDE_FRAME = { stage: STAGE, photo: { width: 400, height: 300 } };

function pinchAndLetGo(distance: number, mid = CENTRE) {
  const pinched = zoom.pinchZoom(START, distance, mid, FRAME);
  return zoom.restingZoom(pinched, pinched.scale, mid, FRAME);
}

describe("clampPan", () => {
  it("stops at the photo's own edges, not the screen's", () => {
    expect(zoom.clampPan(2, 999, 999, WIDE_FRAME)).toEqual({ x: 200, y: 0 });
    expect(zoom.clampPan(4, 999, -999, WIDE_FRAME)).toEqual({ x: 600, y: -200 });
  });

  it("allows no pan at scale 1", () => {
    const pan = zoom.clampPan(1, 50, -50, FRAME);
    expect(Math.abs(pan.x)).toBe(0);
    expect(Math.abs(pan.y)).toBe(0);
  });

  it("keeps a pan inside the edges", () => {
    expect(zoom.clampPan(2, 100, -200, FRAME)).toEqual({ x: 100, y: -200 });
  });

  it("stops at each edge", () => {
    expect(zoom.clampPan(2, 200, 400, FRAME)).toEqual({ x: 200, y: 400 });
    expect(zoom.clampPan(2, -200, -400, FRAME)).toEqual({ x: -200, y: -400 });
  });

  it("pulls a pan back from past each edge", () => {
    expect(zoom.clampPan(2, 201, 401, FRAME)).toEqual({ x: 200, y: 400 });
    expect(zoom.clampPan(2, -201, -401, FRAME)).toEqual({ x: -200, y: -400 });
  });

  it("widens the limit with the scale", () => {
    expect(zoom.clampPan(3, 1000, 1000, FRAME)).toEqual({ x: 400, y: 800 });
  });
});

describe("pinchZoom", () => {
  it("scales with the distance between fingers", () => {
    expect(zoom.pinchZoom(START, 200, { x: 0, y: 0 }, FRAME).scale).toBe(2);
  });

  it("builds on the scale the pinch started at", () => {
    expect(zoom.pinchZoom({ ...START, scale: 2 }, 100, { x: 0, y: 0 }, FRAME).scale).toBe(2);
    expect(zoom.pinchZoom({ ...START, scale: 2 }, 150, { x: 0, y: 0 }, FRAME).scale).toBe(3);
  });

  it("comes to rest at the maximum", () => {
    expect(pinchAndLetGo(400).scale).toBe(zoom.MAX_ZOOM);
    expect(pinchAndLetGo(500).scale).toBe(zoom.MAX_ZOOM);
    expect(zoom.pinchZoom(START, 399, { x: 0, y: 0 }, FRAME).scale).toBe(3.99);
  });

  it("comes to rest at 1 when the fingers close past the start", () => {
    expect(zoom.pinchZoom(START, 100, { x: 0, y: 0 }, FRAME).scale).toBe(1);
    expect(pinchAndLetGo(50).scale).toBe(1);
    expect(zoom.pinchZoom(START, 101, { x: 0, y: 0 }, FRAME).scale).toBe(1.01);
  });

  it("keeps the pinched spot under the fingers", () => {
    const start = { ...START, mid: { x: 10, y: 20 }, x: 4, y: 6 };
    expect(zoom.pinchZoom(start, 200, { x: 30, y: 50 }, FRAME)).toEqual({ scale: 2, x: 30 - (10 - 4) * 2, y: 50 - (20 - 6) * 2 });
  });

  it("uses the ratio to the starting scale for the spot", () => {
    const start = { distance: 100, scale: 2, x: 10, y: 10, mid: { x: 20, y: 40 } };
    expect(zoom.pinchZoom(start, 150, { x: 50, y: 70 }, FRAME)).toEqual({ scale: 3, x: 50 - 10 * 1.5, y: 70 - 30 * 1.5 });
  });

  it("comes to rest inside the edges on both axes", () => {
    expect(pinchAndLetGo(200, { x: 999, y: 999 })).toEqual({ scale: 2, x: 200, y: 400 });
    expect(pinchAndLetGo(200, { x: -999, y: -999 })).toEqual({ scale: 2, x: -200, y: -400 });
  });
});

describe("panZoom", () => {
  const panStart = { touch: { x: 100, y: 100 }, x: 10, y: 20 };

  it("moves by how far the finger moved, keeping the scale", () => {
    expect(zoom.panZoom({ scale: 2, x: 0, y: 0 }, panStart, { x: 130, y: 90 }, FRAME)).toEqual({ scale: 2, x: 40, y: 10 });
  });

  it("comes to rest at each edge", () => {
    const panAndLetGo = (touch: { x: number; y: number }) => zoom.restingZoom(zoom.panZoom({ scale: 2, x: 0, y: 0 }, panStart, touch, FRAME), 2, CENTRE, FRAME);
    expect(panAndLetGo({ x: 290, y: 480 })).toEqual({ scale: 2, x: 200, y: 400 });
    expect(panAndLetGo({ x: 291, y: 481 })).toEqual({ scale: 2, x: 200, y: 400 });
    expect(panAndLetGo({ x: -110, y: -320 })).toEqual({ scale: 2, x: -200, y: -400 });
    expect(panAndLetGo({ x: -111, y: -321 })).toEqual({ scale: 2, x: -200, y: -400 });
  });
});

describe("doubleTapZoom", () => {
  it("zooms to the double-tap scale around the tapped spot", () => {
    expect(zoom.doubleTapZoom({ x: 20, y: -40 }, FRAME)).toEqual({ scale: 2.5, x: -30, y: 60 });
  });

  it("clamps the pan for a tap near an edge", () => {
    expect(zoom.doubleTapZoom({ x: 200, y: 400 }, FRAME)).toEqual({ scale: 2.5, x: -300, y: -600 });
    expect(zoom.doubleTapZoom({ x: -200, y: -400 }, FRAME)).toEqual({ scale: 2.5, x: 300, y: 600 });
  });

  it("clamps the pan at the limit", () => {
    expect(zoom.doubleTapZoom({ x: 1000, y: -1000 }, FRAME)).toEqual({ scale: 2.5, x: -300, y: 600 });
  });
});

describe("a photo pulled past its limits", () => {
  it("follows the finger exactly up to the limit", () => {
    expect(zoom.stretch(200, 200, 400)).toBe(200);
    expect(zoom.stretch(-150, 200, 400)).toBe(-150);
  });

  it("gives less the further it is pulled, the same on both sides", () => {
    const near = zoom.stretch(250, 200, 400) - 200;
    const far = zoom.stretch(400, 200, 400) - 200;
    expect(near).toBeCloseTo(25.73, 2);
    expect(far).toBeCloseTo(86.27, 2);
    expect(zoom.stretch(-250, 200, 400)).toBe(-200 - near);
    expect(zoom.stretch(1_000_000, 200, 400)).toBeLessThan(600);
  });

  it("resists a pinch past either end of the zoom range", () => {
    expect(zoom.pinchZoom(START, 800, CENTRE, FRAME).scale).toBeCloseTo(4 * 2 ** 0.4, 5);
    expect(zoom.pinchZoom(START, 50, CENTRE, FRAME).scale).toBeCloseTo(0.5 ** 0.4, 5);
  });
});

describe("restingZoom", () => {
  it("leaves a zoom inside its limits alone", () => {
    const inside = { scale: 2, x: 0.1, y: -0.3 };
    expect(zoom.restingZoom(inside, 2, { x: 100.7, y: 10.2 }, FRAME)).toEqual(inside);
  });

  it("keeps the pinched spot still while the scale comes back", () => {
    expect(zoom.restingZoom({ scale: 5, x: 0, y: 0 }, 5, { x: 100, y: 50 }, FRAME)).toEqual({ scale: 4, x: 100 - 100 * 0.8, y: 50 - 50 * 0.8 });
  });

  it("shows the whole photo again after a tiny zoom", () => {
    const rest = zoom.restingZoom({ scale: 1.04, x: 5, y: 5 }, 1.04, CENTRE, FRAME);
    expect(rest.scale).toBe(1);
    expect(Math.abs(rest.x) + Math.abs(rest.y)).toBe(0);
  });
});

describe("slideZoom", () => {
  it("carries on the way the finger was going and stops at the edge", () => {
    expect(zoom.slideZoom({ scale: 2, x: 0, y: 0 }, { x: 100, y: -200 }, FRAME)).toEqual({ scale: 2, x: 30, y: -60 });
    expect(zoom.slideZoom({ scale: 2, x: 0, y: 0 }, { x: 9000, y: 0 }, FRAME)).toEqual({ scale: 2, x: 200, y: 0 });
  });
});

describe("needsFullSize", () => {
  it("is true only past 1.5", () => {
    expect(zoom.needsFullSize(1.5)).toBe(false);
    expect(zoom.needsFullSize(1.51)).toBe(true);
    expect(zoom.needsFullSize(1)).toBe(false);
  });
});

describe("shouldSnapBack", () => {
  it("is true only below 1.05", () => {
    expect(zoom.shouldSnapBack(1)).toBe(true);
    expect(zoom.shouldSnapBack(1.04)).toBe(true);
    expect(zoom.shouldSnapBack(1.05)).toBe(false);
    expect(zoom.shouldSnapBack(2)).toBe(false);
  });
});

describe("isSingleTap", () => {
  it("is false when no finger went down", () => {
    expect(zoom.isSingleTap(null, { x: 0, y: 0 })).toBe(false);
  });

  it("is true when the finger moved less than 10", () => {
    expect(zoom.isSingleTap({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(true);
    expect(zoom.isSingleTap({ x: 0, y: 0 }, { x: 9, y: 0 })).toBe(true);
    expect(zoom.isSingleTap({ x: 0, y: 0 }, { x: 0, y: -9 })).toBe(true);
  });

  it("is false at 10 or more", () => {
    expect(zoom.isSingleTap({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(false);
    expect(zoom.isSingleTap({ x: 0, y: 0 }, { x: 0, y: 10 })).toBe(false);
    expect(zoom.isSingleTap({ x: 0, y: 0 }, { x: 8, y: 8 })).toBe(false);
  });
});

describe("isDoubleTap", () => {
  const previous = { x: 100, y: 100, at: 1000 };

  it("is false without a previous tap", () => {
    expect(zoom.isDoubleTap(null, { x: 100, y: 100 }, 1001)).toBe(false);
  });

  it("is true for a quick tap nearby", () => {
    expect(zoom.isDoubleTap(previous, { x: 100, y: 100 }, 1100)).toBe(true);
  });

  it("is true just inside the time window and false at it", () => {
    expect(zoom.isDoubleTap(previous, { x: 100, y: 100 }, 1299)).toBe(true);
    expect(zoom.isDoubleTap(previous, { x: 100, y: 100 }, 1300)).toBe(false);
    expect(zoom.isDoubleTap(previous, { x: 100, y: 100 }, 1301)).toBe(false);
  });

  it("is true just inside the distance window and false at it", () => {
    expect(zoom.isDoubleTap(previous, { x: 139, y: 100 }, 1100)).toBe(true);
    expect(zoom.isDoubleTap(previous, { x: 100, y: 61 }, 1100)).toBe(true);
    expect(zoom.isDoubleTap(previous, { x: 140, y: 100 }, 1100)).toBe(false);
    expect(zoom.isDoubleTap(previous, { x: 100, y: 60 }, 1100)).toBe(false);
  });

  it("needs both the time and the distance", () => {
    expect(zoom.isDoubleTap(previous, { x: 200, y: 100 }, 1100)).toBe(false);
    expect(zoom.isDoubleTap(previous, { x: 100, y: 100 }, 1500)).toBe(false);
    expect(zoom.isDoubleTap(previous, { x: 200, y: 100 }, 1500)).toBe(false);
  });
});
