import { describe, expect, it } from "vitest";
import { afterRefusedPlay, isStopped, isWaiting, keyMeans, startsByItself, tapMeans, whyBroken, type Phase } from "../src/features/event-page/client/_playback";
import { mayPreload, pickPlayer, playersToEmpty } from "../src/features/event-page/client/_player-pool";
import { saveWay } from "../src/features/event-page/client/_save-way";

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
    expect(keyMeans("M", "BUTTON")).toBe("toggle-sound");
    expect(keyMeans(" ", "BODY")).toBe("toggle-play");
    expect(keyMeans(" ", "BUTTON")).toBeNull();
    expect(keyMeans("x", "BODY")).toBeNull();
  });

  it("leaves the arrows to the viewer, and has none that go up or down to another video", () => {
    for (const key of ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "ArrowLeft", "ArrowRight"]) expect(keyMeans(key, "BODY"), key).toBeNull();
  });

  it("leaves Space and M to someone typing a comment", () => {
    expect(keyMeans(" ", "INPUT")).toBeNull();
    expect(keyMeans("m", "INPUT")).toBeNull();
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
