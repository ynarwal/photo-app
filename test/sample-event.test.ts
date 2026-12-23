import { describe, expect, it } from "vitest";
import { createSampleEvent, orderTiles, viewOf, type NewPhoto } from "../src/features/demo/client/_sample-event";

const EVERYTHING = viewOf(new URLSearchParams());
const view = (params: Record<string, string>) => viewOf(new URLSearchParams(params));

function newPhoto(hash: string, album = ""): NewPhoto {
  return { album, addedAt: 1, width: 30, height: 20, hash, original: new Blob([hash], { type: "image/png" }), addresses: { thumb: `blob:t${hash}`, display: `blob:d${hash}`, original: `blob:o${hash}` } };
}

function sampleEvent() {
  const event = createSampleEvent({ eventName: "Lisbon trip", guest: "You", commentMax: 10 });
  event.learn("sample", { likes: 12, comments: 2 });
  return event;
}

describe("a photo the visitor adds", () => {
  it("shows in every view but Highlights and other albums and guests, newest first", () => {
    const event = sampleEvent();
    const first = event.add(newPhoto("a"));
    const second = event.add(newPhoto("b", "2"));
    expect(event.inView(EVERYTHING)).toEqual([second, first]);
    expect(event.inView(view({ mine: "1", sort: "oldest" }))).toEqual([second, first]);
    expect(event.inView(view({ album: "2" }))).toEqual([second]);
    expect(event.inView(view({ album: "1" }))).toEqual([]);
    expect(event.inView(view({ starred: "1" }))).toEqual([]);
    expect(event.inView(view({ by: "Priya" }))).toEqual([]);
    expect(event.inView(view({ by: "You" }))).toEqual([second, first]);
  });

  it("is saved under the event's name, as a real one is", () => {
    const { id, saveName } = sampleEvent().add(newPhoto("a"));
    expect(saveName).toBe(`lisbon-trip-${id.slice(0, 8)}.png`);
  });

  it("stays one photo when the same file is added twice", () => {
    const event = sampleEvent();
    const first = event.add(newPhoto("a"));
    expect(event.add(newPhoto("a"))).toBe(first);
    expect(event.inView(EVERYTHING)).toHaveLength(1);
    expect(event.withHash("a")).toBe(first);
    expect(event.withHash("b")).toBeUndefined();
  });

  it("can be deleted with its like and comments, while a sample photo can't", () => {
    const event = sampleEvent();
    const photo = event.add(newPhoto("a"));
    event.setLiked(photo.id, true);
    event.comment(photo.id, "Mine", 1);
    expect(event.remove([photo.id, "sample"])).toEqual([photo]);
    expect(event.inView(EVERYTHING)).toEqual([]);
    expect(event.isKnown("sample")).toBe(true);
    expect(event.isKnown(photo.id)).toBe(false);
    expect(event.likes(photo.id)).toBe(0);
    expect(event.commentCount(photo.id)).toBe(0);
    expect(event.remove([photo.id])).toEqual([]);
  });
});

describe("likes and comments", () => {
  it("adds the visitor's like to the sample's own, once", () => {
    const event = sampleEvent();
    expect(event.setLiked("sample", true)).toBe(13);
    expect(event.setLiked("sample", true)).toBe(13);
    expect(event.isLiked("sample")).toBe(true);
    expect(event.likers("sample", ["Priya"])).toEqual(["Priya", "You"]);
    expect(event.setLiked("sample", false)).toBe(12);
    expect(event.likers("sample", ["Priya"])).toEqual(["Priya"]);
    expect(event.setLiked("nowhere", true)).toBeNull();
  });

  it("keeps a trimmed comment after the sample's own, and refuses one that is empty, too long or on no photo", () => {
    const event = sampleEvent();
    const others = [{ id: 1, guest_name: "Leo", body: "Frame it" }];
    expect(event.comment("sample", " Lovely ", 5)).toEqual({ id: "own-1", guest_name: "You", body: "Lovely", created_at: 5 });
    expect(event.commentsOn("sample", others)).toEqual([...others, { id: "own-1", guest_name: "You", body: "Lovely", created_at: 5 }]);
    expect(event.commentCount("sample")).toBe(3);
    expect(event.comment("sample", "x".repeat(10), 5)).not.toBeNull();
    for (const refused of ["", "   ", "x".repeat(11)]) expect(event.comment("sample", refused, 5)).toBeNull();
    expect(event.comment("nowhere", "Hi", 5)).toBeNull();
    expect(event.commentCount("sample")).toBe(4);
  });

  it("shows a new name on everything the visitor did before", () => {
    const event = sampleEvent();
    event.add(newPhoto("a"));
    event.setLiked("sample", true);
    event.comment("sample", "Hi", 5);
    event.rename("Zoe");
    expect(event.guest()).toBe("Zoe");
    expect(event.likers("sample", [])).toEqual(["Zoe"]);
    expect(event.commentsOn("sample", []).map((comment) => comment.guest_name)).toEqual(["Zoe"]);
    expect(event.inView(view({ by: "Zoe" }))).toHaveLength(1);
    expect(event.inView(view({ by: "You" }))).toEqual([]);
  });
});

describe("the order of the visitor's photos among the sample's", () => {
  const own = [{ id: "new", likes: 0 }, { id: "older", likes: 5 }];
  const ids = (tiles: { id: string }[]) => tiles.map((tile) => tile.id);

  it("puts them first when newest, last when oldest, and by likes when most liked", () => {
    const newest = [{ id: "s1", likes: 2 }, { id: "s2", likes: 9 }];
    expect(ids(orderTiles("newest", own, newest))).toEqual(["new", "older", "s1", "s2"]);
    expect(ids(orderTiles("oldest", own, [...newest].reverse()))).toEqual(["s2", "s1", "older", "new"]);
    expect(ids(orderTiles("liked", own, newest))).toEqual(["s2", "older", "s1", "new"]);
    expect(ids(own)).toEqual(["new", "older"]);
  });

  it("puts the newer of two equally liked photos first", () => {
    expect(ids(orderTiles("liked", [{ id: "own", likes: 1 }], [{ id: "s1", likes: 1 }]))).toEqual(["own", "s1"]);
  });
});
