import { describe, expect, it } from "vitest";
import { clipLength, countedMedia, mediaNoun, spokenClipLength } from "../src/core/clip-words";
import { clipAlt } from "../src/core/comment-format";
import { waitingLabel } from "../src/features/event-page/client/_new-photo-check";

describe("a clip's length", () => {
  it.each([
    [12_000, "0:12"],
    [12_400, "0:12"],
    [59_600, "1:00"],
    [65_000, "1:05"],
    [200, "0:01"],
  ])("shows %i ms as %s", (durationMs, shown) => {
    expect(clipLength(durationMs)).toBe(shown);
  });

  it("is said in seconds", () => {
    expect(spokenClipLength(12_000)).toBe("12 seconds");
    expect(spokenClipLength(900)).toBe("1 second");
  });

  it("comes last in a video's description", () => {
    const at = new Date(2026, 5, 10, 21, 41).getTime();
    expect(clipAlt("Priya", at, 12_000)).toMatch(/^Video by Priya, 9:41\s?pm, 12 seconds$/);
    expect(clipAlt("Priya", 0, 12_000)).toBe("Video by Priya, 12 seconds");
  });
});

describe("counting photos and videos", () => {
  it.each([
    [{ photos: 1, clips: 0 }, "photo"],
    [{ photos: 0, clips: 0 }, "photos"],
    [{ photos: 0, clips: 1 }, "video"],
    [{ photos: 0, clips: 2 }, "videos"],
    [{ photos: 1, clips: 1 }, "photos and videos"],
  ])("calls %o %s", (counted, noun) => {
    expect(mediaNoun(counted)).toBe(noun);
  });

  it("puts the number first", () => {
    expect(countedMedia({ photos: 1200, clips: 3 })).toBe("1,203 photos and videos");
    expect(countedMedia({ photos: 0, clips: 1 }, "new")).toBe("1 new video");
  });

  it("names what is waiting in the new photos button", () => {
    const photo = { id: "a", name: "Ann", album: "" };
    expect(waitingLabel([photo])).toBe("1 new photo");
    expect(waitingLabel([photo, { ...photo, id: "b" }])).toBe("2 new photos");
    expect(waitingLabel([{ ...photo, ms: 9000 }])).toBe("1 new video");
    expect(waitingLabel([photo, { ...photo, id: "b", ms: 9000 }])).toBe("2 new photos and videos");
  });
});
