import { describe, expect, it } from "vitest";
import { commentAuthor, postFailureMessage, saysLoadFailed, withoutComment, withPosted } from "../src/features/event-page/client/_comment-list";

const FIRST = { id: 1, body: "First" };
const MINE = { id: 2, body: "Mine" };

describe("comments posted while the list is loading", () => {
  it("stay when the list was read before they were saved", () => {
    expect(withPosted([], [MINE])).toEqual([MINE]);
    expect(withPosted([FIRST], [MINE])).toEqual([FIRST, MINE]);
  });

  it("show once when the list already has them", () => {
    expect(withPosted([FIRST, MINE], [MINE])).toEqual([FIRST, MINE]);
  });

  it("leave a list alone when nothing was posted", () => {
    expect(withPosted([FIRST], [])).toEqual([FIRST]);
  });
});

describe("a deleted comment", () => {
  it("stays gone when the list loads later", () => {
    const posted = withoutComment([MINE, { id: 3, body: "Mine too" }], MINE.id);
    expect(withPosted([FIRST], posted)).toEqual([FIRST, { id: 3, body: "Mine too" }]);
  });
});

describe("saying the comments did not load", () => {
  it("happens every time someone opens the comments", () => {
    expect(saysLoadFailed({ isAskedFor: true, hasSaidSo: false })).toBe(true);
    expect(saysLoadFailed({ isAskedFor: true, hasSaidSo: true })).toBe(true);
  });

  it("happens once for loads that start by themselves, so stepping through photos doesn't nag", () => {
    expect(saysLoadFailed({ isAskedFor: false, hasSaidSo: false })).toBe(true);
    expect(saysLoadFailed({ isAskedFor: false, hasSaidSo: true })).toBe(false);
  });
});

describe("the words shown when a comment can't be posted", () => {
  const FALLBACK = "Couldn’t post the comment.";

  it("are the server's when it turned the comment away, such as for the hourly limit", () => {
    const limit = "You’ve posted a lot of comments in the last hour. Please wait a little and try again.";
    expect(postFailureMessage(429, limit, FALLBACK)).toBe(limit);
    expect(postFailureMessage(403, "Reload the page to comment.\n", FALLBACK)).toBe("Reload the page to comment.");
  });

  it("are the fallback when the network failed, the server broke or sent a page", () => {
    expect(postFailureMessage(null, "", FALLBACK)).toBe(FALLBACK);
    expect(postFailureMessage(500, "Internal error", FALLBACK)).toBe(FALLBACK);
    expect(postFailureMessage(429, "  ", FALLBACK)).toBe(FALLBACK);
    expect(postFailureMessage(403, "<!doctype html><p>Blocked</p>", FALLBACK)).toBe(FALLBACK);
  });
});

describe("who a comment is shown as written by", () => {
  it("tags only comments the server marks as the host's", () => {
    expect(commentAuthor({ guest_name: "Host", by_host: true })).toEqual({ name: "", hasHostTag: true });
    expect(commentAuthor({ guest_name: "Sam", by_host: true })).toEqual({ name: "Sam", hasHostTag: true });
    expect(commentAuthor({ guest_name: " HOST ", by_host: false })).toEqual({ name: " HOST ", hasHostTag: false });
    expect(commentAuthor({ guest_name: "Host" })).toEqual({ name: "Host", hasHostTag: false });
  });
});
