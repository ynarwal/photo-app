import { describe, expect, it } from "vitest";
import { parseComment, parseComments, parseLike } from "../src/features/reels/client/_answers";
import { afterRefusedPlay, clipFit, isStopped, isWaiting, keyMeans, startsByItself, tapMeans, whyBroken, type Phase } from "../src/features/reels/client/_playback";
import { mayPreload, pickPlayer, playersToEmpty } from "../src/features/reels/client/_player-pool";
import { listOf, mountedPlaces, onlyReel, pageToLoad, parseReelPage, placeOf, reelAt, withChanges, withoutReel, withPage, type Reel } from "../src/features/reels/client/_reel-list";
import { commentsLabel, countText, deleteQuestion, likeLabel, reelAnnouncement } from "../src/features/reels/client/_reel-words";
import { saveWay } from "../src/features/reels/client/_save-way";

function reel(id: string, changes: Partial<Reel> = {}): Reel {
  return { id, point: `1000,${id}`, name: "Ann", at: 1000, ms: 9000, width: 720, height: 1280, bytes: 1000, saveName: "a.mp4", likes: 0, comments: 0, liked: false, mine: false, pending: false, reported: false, ...changes };
}
const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => reel(String(from + i)));
const ids = (reels: readonly Reel[]) => reels.map((r) => r.id);

describe("reading a page of clips", () => {
  const sent = { id: "a", point: "5,1", name: "Ann", at: 5, ms: 9000, width: null, height: 1280, bytes: 10, saveName: "a.mp4", likes: 2, comments: 1, liked: true, mine: false, pending: false };

  it("keeps the clips it understands", () => {
    expect(parseReelPage({ reels: [sent, { id: 7 }, null], before: 3, total: 9 })).toEqual({ reels: [{ ...sent, reported: false }], before: 3, total: 9 });
  });

  it.each([null, "no", {}, { reels: [], before: "0", total: 1 }, { reels: "a", before: 0, total: 1 }])("refuses %o", (answer) => {
    expect(parseReelPage(answer)).toBeNull();
  });
});

describe("the list of clips", () => {
  it("starts with only the tapped clip, then takes its place among the rest", () => {
    expect(onlyReel(reel("5"))).toMatchObject({ start: 0, total: 1 });
    const list = listOf({ reels: run(3, 7), before: 3, total: 20 });
    expect(placeOf(list, "5")).toBe(5);
    expect(reelAt(list, 5)?.id).toBe("5");
    expect(reelAt(list, 2)).toBeNull();
    expect(placeOf(list, "9")).toBeNull();
  });

  it("asks for older clips near the end and newer ones near the start", () => {
    const list = listOf({ reels: run(10, 39), before: 10, total: 60 });
    expect(pageToLoad(list, 25)).toBeNull();
    expect(pageToLoad(list, 35)).toEqual({ kind: "older", than: "1000,39" });
    expect(pageToLoad(list, 14)).toEqual({ kind: "newer", than: "1000,10" });
  });

  it("asks for nothing at either end of all the clips, or before the feed has answered", () => {
    const list = listOf({ reels: run(0, 3), before: 0, total: 4 });
    expect(pageToLoad(list, 0)).toBeNull();
    expect(pageToLoad(list, 3)).toBeNull();
    expect(pageToLoad({ start: 4, reels: [reel("5", { point: "" })], total: 20 }, 4)).toBeNull();
    expect(pageToLoad({ start: 0, reels: [], total: 0 }, 0)).toBeNull();
  });

  it("adds an older page after what it has, without repeats", () => {
    const list = withPage(listOf({ reels: run(0, 4), before: 0, total: 8 }), { reels: run(4, 6), before: 4, total: 8 }, "older");
    expect(ids(list.reels)).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
    expect(list).toMatchObject({ start: 0, total: 8 });
  });

  it("ends the list where the server says it ends, when clips went since the last page", () => {
    const list = withPage(listOf({ reels: run(0, 4), before: 0, total: 20 }), { reels: [], before: 0, total: 0 }, "older");
    expect(list.total).toBe(5);
  });

  it("adds a newer page in front and moves the rest along when clips arrived meanwhile", () => {
    const before = listOf({ reels: run(3, 5), before: 3, total: 10 });
    const same = withPage(before, { reels: run(1, 2), before: 1, total: 10 }, "newer");
    expect(same).toMatchObject({ start: 1, total: 10 });
    expect(placeOf(same, "3")).toBe(3);
    const moved = withPage(before, { reels: run(1, 2), before: 2, total: 11 }, "newer");
    expect(moved).toMatchObject({ start: 2, total: 11 });
    expect(placeOf(moved, "3")).toBe(4);
  });

  it("closes the gap a deleted clip leaves", () => {
    const list = withoutReel(listOf({ reels: run(3, 5), before: 3, total: 10 }), "4");
    expect(list.total).toBe(9);
    expect(reelAt(list, 4)?.id).toBe("5");
    expect(withoutReel(list, "4")).toEqual(list);
  });

  it("changes one clip's counts and leaves the others", () => {
    const list = withChanges(listOf({ reels: run(0, 1), before: 0, total: 2 }), "1", { likes: 4, liked: true });
    expect(reelAt(list, 1)).toMatchObject({ likes: 4, liked: true });
    expect(reelAt(list, 0)).toMatchObject({ likes: 0, liked: false });
  });

  it("keeps at most seven slides in the page with 500 clips", () => {
    const list = listOf({ reels: run(0, 499), before: 0, total: 500 });
    expect(mountedPlaces(list, 250)).toEqual([247, 248, 249, 250, 251, 252, 253]);
    expect(mountedPlaces(list, 0)).toEqual([0, 1, 2, 3]);
    expect(mountedPlaces(list, 499)).toEqual([496, 497, 498, 499]);
  });
});

describe("the three players", () => {
  it("uses the one already holding the clip, then an empty one, then one nobody needs", () => {
    expect(pickPlayer(["a", "b", null], "b", ["b"])).toBe(1);
    expect(pickPlayer(["a", null, "c"], "d", ["d"])).toBe(1);
    expect(pickPlayer(["a", "b", "c"], "d", ["d", "a", "c"])).toBe(1);
  });

  it("empties the players whose clips are out of reach", () => {
    expect(playersToEmpty(["a", null, "c"], ["c", "d"])).toEqual([0]);
  });

  it("fetches ahead unless the guest saves data or the signal is slow", () => {
    expect(mayPreload(undefined)).toBe(true);
    expect(mayPreload({ saveData: false, effectiveType: "4g" })).toBe(true);
    expect(mayPreload({ saveData: true, effectiveType: "4g" })).toBe(false);
    expect(mayPreload({ effectiveType: "2g" })).toBe(false);
    expect(mayPreload({ effectiveType: "slow-2g" })).toBe(false);
  });
});

describe("playing a clip", () => {
  const silent = { isMuted: true, hadSound: false };

  it("turns the sound on with the first tap, then pauses and plays", () => {
    expect(tapMeans("playing", silent)).toBe("turn-sound-on");
    expect(tapMeans("playing", { isMuted: false, hadSound: true })).toBe("pause");
    expect(tapMeans("playing", { isMuted: true, hadSound: true })).toBe("pause");
    expect(tapMeans("paused", silent)).toBe("play");
    expect(tapMeans("blocked", silent)).toBe("play");
    expect(tapMeans("failed", silent)).toBe("nothing");
  });

  it("knows when it waits and when it is stopped", () => {
    const phases: Phase[] = ["loading", "playing", "stalled", "paused", "blocked", "failed"];
    expect(phases.filter(isWaiting)).toEqual(["loading", "stalled"]);
    expect(phases.filter(isStopped)).toEqual(["paused", "blocked"]);
  });

  it("reads the keys, leaving Space to a focused button", () => {
    expect(keyMeans("ArrowDown", "BUTTON")).toBe("next");
    expect(keyMeans("PageUp", "BODY")).toBe("previous");
    expect(keyMeans("ArrowRight", "BUTTON")).toBe("step-right");
    expect(keyMeans("ArrowLeft", "BODY")).toBe("step-left");
    expect(keyMeans("M", "BUTTON")).toBe("toggle-sound");
    expect(keyMeans(" ", "BODY")).toBe("toggle-play");
    expect(keyMeans(" ", "BUTTON")).toBeNull();
    expect(keyMeans("x", "BODY")).toBeNull();
  });

  it("asks for a tap only when the browser refuses to play even without sound", () => {
    expect(afterRefusedPlay("AbortError", true)).toBe("ignore");
    expect(afterRefusedPlay("NotAllowedError", false)).toBe("play-muted");
    expect(afterRefusedPlay("NotAllowedError", true)).toBe("wait-for-tap");
  });

  it("waits for the first press with reduced motion, then plays the next clips by itself", () => {
    expect(startsByItself({ reducesMotion: false, hasPressedPlay: false })).toBe(true);
    expect(startsByItself({ reducesMotion: true, hasPressedPlay: false })).toBe(false);
    expect(startsByItself({ reducesMotion: true, hasPressedPlay: true })).toBe(true);
  });

  it("tells a deleted clip from one this device can't play and from no signal", () => {
    expect(whyBroken(404)).toBe("gone");
    expect(whyBroken(206)).toBe("unplayable");
    expect(whyBroken(200)).toBe("unplayable");
    expect(whyBroken(503)).toBe("offline");
    expect(whyBroken(null)).toBe("offline");
  });

  it("fills an upright phone with an upright clip and shows everything else whole", () => {
    const phone = { width: 390, height: 844 };
    expect(clipFit({ width: 1080, height: 1920 }, phone)).toBe("cover");
    expect(clipFit({ width: 1080, height: 1350 }, phone)).toBe("contain");
    expect(clipFit({ width: 1920, height: 1080 }, phone)).toBe("contain");
    expect(clipFit({ width: 1920, height: 1080 }, { width: 1920, height: 1080 })).toBe("contain");
    expect(clipFit({ width: 1080, height: 1920 }, { width: 1280, height: 800 })).toBe("contain");
    expect(clipFit({ width: null, height: null }, phone)).toBe("contain");
    expect(clipFit({ width: 1080, height: 1920 }, { width: 0, height: 0 })).toBe("contain");
  });
});

describe("saving a clip", () => {
  const phone = { bytes: 5_000_000, canShareFiles: true, hasTouch: true, isIphoneApp: false };

  it("shares a small clip from a phone", () => {
    expect(saveWay(phone)).toBe("share");
  });

  it("never reads a large clip, or one of unknown size, into memory", () => {
    expect(saveWay({ ...phone, bytes: 100_000_000 })).toBe("link");
    expect(saveWay({ ...phone, bytes: null })).toBe("link");
  });

  it("downloads on a computer, and through a zip in the iPhone app", () => {
    expect(saveWay({ ...phone, hasTouch: false })).toBe("link");
    expect(saveWay({ ...phone, bytes: 100_000_000, isIphoneApp: true })).toBe("zip");
  });
});

describe("words and answers", () => {
  it("names the counts for a screen reader", () => {
    expect(likeLabel(1)).toBe("Like, 1 like");
    expect(likeLabel(1200)).toBe("Like, 1,200 likes");
    expect(commentsLabel(3)).toBe("Comments, 3");
    expect(countText(1200)).toBe("1,200");
    expect(reelAnnouncement({ name: "Ann", ms: 12_000 })).toBe("Video by Ann, 12 seconds");
  });

  it("says who loses the video when it is deleted", () => {
    expect(deleteQuestion(true)).toBe("Delete this video for everyone? This can’t be undone.");
    expect(deleteQuestion(false)).toBe("Delete your video? This can’t be undone.");
  });

  it("reads likes and comments, and refuses anything else", () => {
    expect(parseLike({ liked: true, count: 3 })).toEqual({ liked: true, likes: 3 });
    expect(parseLike(null)).toBeNull();
    const row = { id: 1, guest_name: "Ann", body: "Lovely", created_at: 5 };
    const comment = { id: 1, name: "Ann", body: "Lovely", at: 5 };
    expect(parseComment(row)).toEqual(comment);
    expect(parseComment("no")).toBeNull();
    expect(parseComments({ comments: [row, {}] })).toEqual([comment]);
    expect(parseComments({})).toBeNull();
  });
});
