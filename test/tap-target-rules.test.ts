import { describe, expect, it } from "vitest";
import { type MeasuredControl, tapProblems } from "../e2e/tap-target-rules";

const like: MeasuredControl = { control: "#like-full", name: "Like", tapWidth: 60, tapHeight: 52, coveredBy: null };

describe("tapProblems", () => {
  it("passes a named control with room for a finger", () => {
    expect(tapProblems([like], { isTouch: true })).toEqual([]);
    expect(tapProblems([{ ...like, tapWidth: 44, tapHeight: 43 }], { isTouch: true })).toEqual([]);
  });

  it("names a control too small for a finger, and its size", () => {
    expect(tapProblems([{ ...like, tapHeight: 30 }], { isTouch: true })).toEqual(["#like-full takes taps on only 60 by 30px, less than 44 by 44px"]);
    expect(tapProblems([{ ...like, tapWidth: 42 }], { isTouch: true })).toHaveLength(1);
  });

  it("lets a mouse have smaller targets", () => {
    expect(tapProblems([{ ...like, tapHeight: 30 }], { isTouch: false })).toEqual([]);
  });

  it("says what covers a control, whatever points at it", () => {
    const covered = { ...like, tapWidth: 0, tapHeight: 0, coveredBy: "#comments-scrim" };
    for (const isTouch of [true, false]) expect(tapProblems([covered], { isTouch })).toEqual(["#like-full is covered by #comments-scrim at its centre"]);
  });

  it("says when a screen reader would have nothing to read out", () => {
    expect(tapProblems([{ ...like, name: " " }], { isTouch: false })).toEqual(["#like-full has no accessible name"]);
  });

  it("excuses only the size of a known exception, not a missing name or something covering it", () => {
    const known = [{ control: "#like-full", reason: "a test" }];
    expect(tapProblems([{ ...like, tapHeight: 30 }], { isTouch: true, known })).toEqual([]);
    expect(tapProblems([{ ...like, name: "", coveredBy: "#toast" }], { isTouch: true, known })).toHaveLength(2);
    expect(tapProblems([{ ...like, control: "#other", tapHeight: 30 }], { isTouch: true, known })).toHaveLength(1);
  });
});
