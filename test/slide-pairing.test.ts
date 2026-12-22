import { beforeAll, describe, expect, it } from "vitest";

type Pairing = typeof import("../src/features/slideshow/client/_slide-pairing");
let pairing: Pairing;

beforeAll(async () => {
  pairing = await import("../src/features/slideshow/client/_slide-pairing");
});

const FRESH = { isFirst: true, isFailed: false, isUsed: false, isKnownLandscape: false };

describe("isPortrait", () => {
  it("is true only when taller than wide", () => {
    expect(pairing.isPortrait(100, 101)).toBe(true);
    expect(pairing.isPortrait(100, 100)).toBe(false);
    expect(pairing.isPortrait(101, 100)).toBe(false);
    expect(pairing.isPortrait(0, 0)).toBe(false);
  });
});

describe("maxAcrossScreen", () => {
  it("shows one photo on a portrait or square screen", () => {
    expect(pairing.maxAcrossScreen(900, 1600)).toBe(1);
    expect(pairing.maxAcrossScreen(1000, 1000)).toBe(1);
  });

  it("shows two across a landscape screen", () => {
    expect(pairing.maxAcrossScreen(1001, 1000)).toBe(2);
    expect(pairing.maxAcrossScreen(1920, 1080)).toBe(2);
    expect(pairing.maxAcrossScreen(2399, 1000)).toBe(2);
  });

  it("shows three across a very wide screen, from 2.4 to 1", () => {
    expect(pairing.maxAcrossScreen(2400, 1000)).toBe(3);
    expect(pairing.maxAcrossScreen(3840, 1080)).toBe(3);
  });
});

describe("beforeLoad", () => {
  it("loads a fresh photo, first or not", () => {
    expect(pairing.beforeLoad(FRESH)).toBe("load");
    expect(pairing.beforeLoad({ ...FRESH, isFirst: false })).toBe("load");
  });

  it("stops without putting back a photo that failed to load", () => {
    expect(pairing.beforeLoad({ ...FRESH, isFailed: true })).toBe("stop");
    expect(pairing.beforeLoad({ ...FRESH, isFailed: true, isUsed: true, isKnownLandscape: true, isFirst: false })).toBe("stop");
  });

  it("puts back a photo already on this slide", () => {
    expect(pairing.beforeLoad({ ...FRESH, isUsed: true })).toBe("put-back");
    expect(pairing.beforeLoad({ ...FRESH, isUsed: true, isFirst: false })).toBe("put-back");
  });

  it("puts back a known landscape photo only when it is not first", () => {
    expect(pairing.beforeLoad({ ...FRESH, isKnownLandscape: true })).toBe("load");
    expect(pairing.beforeLoad({ ...FRESH, isKnownLandscape: true, isFirst: false })).toBe("put-back");
  });

  it("gives a video a slide to itself", () => {
    expect(pairing.beforeLoad({ ...FRESH, isClip: true })).toBe("load");
    expect(pairing.beforeLoad({ ...FRESH, isClip: true, isFirst: false })).toBe("put-back");
  });
});

describe("afterLoad", () => {
  it("keeps a first portrait photo and lets the slide fill", () => {
    expect(pairing.afterLoad(true, true)).toBe("keep");
  });

  it("keeps a first landscape photo and ends the slide", () => {
    expect(pairing.afterLoad(true, false)).toBe("keep-and-stop");
  });

  it("keeps a later portrait photo", () => {
    expect(pairing.afterLoad(false, true)).toBe("keep");
  });

  it("puts back a later landscape photo", () => {
    expect(pairing.afterLoad(false, false)).toBe("put-back");
  });
});
