import { describe, expect, it } from "vitest";
import { afterOriginal, MAX_AUTO_RETRIES, nextToSend, retryDelayMs } from "../src/features/event-page/client/_upload-queue";

type Photo = { name: string; state: string; prepared: object | null; prepareFailure: string | null };
const photo = (name: string, state: string, prepared: object | null = {}, prepareFailure: string | null = null): Photo => ({ name, state, prepared, prepareFailure });
const original = (name: string, state = "waiting") => ({ name, state });

describe("nextToSend", () => {
  it("sends a photo's small copies before any original", () => {
    expect(nextToSend([photo("a", "waiting")], [original("x")])).toEqual({ kind: "small copies", item: photo("a", "waiting") });
  });

  it("sends a photo that couldn't be prepared, so it can fail with its reason", () => {
    expect(nextToSend([photo("a", "waiting", null, "unreadable")], [])?.item).toMatchObject({ name: "a" });
  });

  it("holds the originals while a photo is still being saved or prepared", () => {
    expect(nextToSend([photo("a", "saving", null)], [original("x")])).toBeNull();
    expect(nextToSend([photo("a", "waiting", null)], [original("x")])).toBeNull();
  });

  it("sends an original once no photo is queued, even while others send, back off or failed", () => {
    const photos = [photo("a", "uploading"), photo("b", "retrying"), photo("c", "failed")];
    expect(nextToSend(photos, [original("x", "sending"), original("y")])).toEqual({ kind: "original", item: original("y") });
  });

  it("has nothing to send when every original is sending or backing off", () => {
    expect(nextToSend([], [original("x", "sending"), original("y", "retrying"), original("z", "paused")])).toBeNull();
    expect(nextToSend([], [])).toBeNull();
  });
});

describe("retryDelayMs", () => {
  it("doubles from two seconds and stops growing at thirty", () => {
    expect([0, 1, 2, 3, 4, 5].map(retryDelayMs)).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
    expect(MAX_AUTO_RETRIES).toBe(6);
  });
});

describe("afterOriginal", () => {
  it("is done when the original arrived or the photo is gone, whatever the attempts", () => {
    expect(afterOriginal({ kind: "complete" }, 0)).toBe("done");
    expect(afterOriginal({ kind: "gone" }, MAX_AUTO_RETRIES)).toBe("done");
  });

  it("gives up at once on a refusal, since sending it again won't change the answer", () => {
    expect(afterOriginal({ kind: "turned-down", message: "The photo is over 25 MB." }, 0)).toBe("give up");
  });

  it("retries a dropped connection or a busy server until the last try, then pauses", () => {
    const dropped = { kind: "temporary", message: "The connection dropped." } as const;
    expect(afterOriginal(dropped, MAX_AUTO_RETRIES - 1)).toBe("retry");
    expect(afterOriginal({ kind: "limited", message: "Too many." }, 0)).toBe("retry");
    expect(afterOriginal(dropped, MAX_AUTO_RETRIES)).toBe("pause");
  });
});
