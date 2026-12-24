import { describe, expect, it } from "vitest";
import { roomLeftNews } from "../src/features/guestbook/client/_room-left";

describe("what a screen reader hears while a note is typed", () => {
  it("is nothing until the note is within 50 letters of its limit", () => {
    expect(roomLeftNews(0, 1000)).toBe("");
    expect(roomLeftNews(949, 1000)).toBe("");
    expect(roomLeftNews(950, 1000)).toBe("About 50 letters left");
  });

  it("changes every ten letters, not on each one", () => {
    const heard = Array.from({ length: 50 }, (_, i) => roomLeftNews(951 + i, 1000));
    expect([...new Set(heard)]).toEqual(["About 50 letters left", "About 40 letters left", "About 30 letters left", "About 20 letters left", "About 10 letters left", "No room for more letters"]);
  });
});
