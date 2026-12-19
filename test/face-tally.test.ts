import { describe, expect, it } from "vitest";
import { noTime, resultRows, resultText, tally, type CheckedPhoto, type TestRun } from "../src/features/faces/client/_tally";

const photo = (id: string, score: number, faces = 1): CheckedPhoto => ({ id, score, faces, bytes: 500_000, usedBiggerCopy: id === "b", times: { ...noTime(), findFaces: 250, drawFaces: 1500 } });
const PHOTOS = [photo("a", 0.8), photo("b", 0.36), photo("c", 0.35), photo("d", 0.5), photo("e", -1, 0)];
const MINE = new Set(["a", "b", "c"]);
const RUN: TestRun = { photos: PHOTOS, seconds: 2, loadSeconds: 1.25, failed: 0, helpers: 2, firstMatchSeconds: 0.84 };

describe("how well a face test did", () => {
  it("counts a score at the needed mark as found", () => {
    expect(tally(PHOTOS, MINE, 0.36)).toEqual({ mine: 3, found: 3, correct: 2, wrong: 1 });
    expect(tally(PHOTOS, MINE, 0.81)).toEqual({ mine: 3, found: 0, correct: 0, wrong: 0 });
  });

  it("ignores a tapped photo that is no longer in the event", () => {
    expect(tally(PHOTOS, new Set(["a", "deleted"]), 0.36).mine).toBe(1);
  });

  it("shows the share found, the share wrong and the time for 300 photos", () => {
    const rows = Object.fromEntries(resultRows(RUN, MINE, 0.36));
    expect(rows).toMatchObject({
      "Your photos it found": "67% (2 of 3)",
      "Found photos that are wrong": "33% (1 of 3)",
      "Photos checked": "5",
      "Time for 300 photos": "120 s",
      "Photo data": "2.5 MB",
      "Needed the bigger copy": "1",
      "Loading the models": "1.3 s",
    });
  });

  it("asks for taps before judging, and says how many photos failed", () => {
    const rows = Object.fromEntries(resultRows({ photos: [], seconds: 0, loadSeconds: 0, failed: 2, helpers: 1, firstMatchSeconds: null }, new Set(), 0.36));
    expect(rows["Your photos it found"]).toBe("Tap your photos first");
    expect(rows["Photos checked"]).toBe("0, and 2 failed");
    expect(rows["Time for 300 photos"]).toBe("0 s");
    expect(rows["First match after"]).toBe("No match");
  });

  it("adds up each step over all the photos, so the slow one stands out", () => {
    const rows = Object.fromEntries(resultRows(RUN, MINE, 0.36));
    expect(rows).toMatchObject({
      "First match after": "0.8 s",
      "Photos checked at once": "2",
      "Faces compared": "4",
      Downloading: "0.0 s",
      "Finding faces": "1.3 s",
      "Drawing faces": "7.5 s",
      "Comparing faces": "0.0 s",
    });
    expect(resultText(RUN, MINE, 0.36, "Test phone")).toContain("Drawing faces: 7.5 s");
  });

  it("copies scores split by whose they are, without any photo id", () => {
    const run = { ...RUN, photos: [photo("id-mine", 0.8), photo("id-other", 0.2), photo("id-empty", -1, 0)] };
    const text = resultText(run, new Set(["id-mine"]), 0.36, "Test phone");
    expect(text).toContain("Phone: Test phone");
    expect(text).toContain("0.36: found 1 of 1, 0 wrong");
    expect(text).toContain("Scores of my photos: 0.80\nScores of other photos: 0.20");
    expect(text).not.toContain("id-");
  });
});
