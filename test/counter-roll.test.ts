import { beforeAll, describe, expect, it } from "vitest";

type CounterRollModule = typeof import("../src/client/_counter-roll");

let counterRoll: CounterRollModule["counterRoll"];

beforeAll(async () => {
  ({ counterRoll } = await import("../src/client/_counter-roll"));
});

const JUMP = { kind: "jump" };
const STEP = { kind: "roll", stepMs: 180 };

describe("counterRoll without a roll span", () => {
  it("rolls one step up", () => {
    expect(counterRoll(3, 4, false, 0)).toEqual(STEP);
  });

  it("rolls five steps up and jumps at six", () => {
    expect(counterRoll(0, 5, false, 0)).toEqual(STEP);
    expect(counterRoll(0, 6, false, 0)).toEqual(JUMP);
    expect(counterRoll(10, 15, false, 0)).toEqual(STEP);
    expect(counterRoll(10, 16, false, 0)).toEqual(JUMP);
  });

  it("jumps when the number stays the same or goes down", () => {
    expect(counterRoll(4, 4, false, 0)).toEqual(JUMP);
    expect(counterRoll(4, 3, false, 0)).toEqual(JUMP);
    expect(counterRoll(4, 0, false, 0)).toEqual(JUMP);
  });

  it("jumps with reduced motion even for one step", () => {
    expect(counterRoll(3, 4, true, 0)).toEqual(JUMP);
  });

  it("treats a negative span like no span", () => {
    expect(counterRoll(3, 4, false, -1)).toEqual(STEP);
    expect(counterRoll(0, 6, false, -1)).toEqual(JUMP);
  });
});

describe("counterRoll with a roll span", () => {
  it("spreads the span over the steps", () => {
    expect(counterRoll(0, 4, false, 2000)).toEqual({ kind: "roll", stepMs: 500 });
  });

  it("rolls a big jump instead of jumping", () => {
    expect(counterRoll(0, 100, false, 5000)).toEqual({ kind: "roll", stepMs: 50 });
  });

  it("never steps faster than 10ms", () => {
    expect(counterRoll(0, 100, false, 500)).toEqual({ kind: "roll", stepMs: 10 });
    expect(counterRoll(0, 100, false, 1000)).toEqual({ kind: "roll", stepMs: 10 });
    expect(counterRoll(0, 100, false, 1100)).toEqual({ kind: "roll", stepMs: 11 });
  });

  it("jumps with reduced motion", () => {
    expect(counterRoll(0, 100, true, 5000)).toEqual(JUMP);
    expect(counterRoll(0, 1, true, 5000)).toEqual(JUMP);
  });

  it("jumps when the number stays the same or goes down", () => {
    expect(counterRoll(5, 5, false, 5000)).toEqual(JUMP);
    expect(counterRoll(5, 2, false, 5000)).toEqual(JUMP);
  });
});
