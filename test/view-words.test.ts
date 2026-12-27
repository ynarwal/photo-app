import { expect, it } from "vitest";
import { viewWords } from "../src/features/event-page/client/_view-words";

const everything = { photos: 12, sort: "newest", by: "", isMine: false };

it("says how many photos are shown, by whom and in what order", () => {
  expect(viewWords(everything)).toBe("12 photos, newest first");
  expect(viewWords({ ...everything, photos: 1, by: "Ana", sort: "oldest" })).toBe("1 photo by Ana, oldest first");
  expect(viewWords({ ...everything, photos: 1500, sort: "liked" })).toBe("1,500 photos, most liked first");
});

it("says what an empty Mine tab is for", () => {
  expect(viewWords({ ...everything, photos: 0, isMine: true })).toBe("Photos you add show up here");
  expect(viewWords({ ...everything, photos: 0 })).toBe("0 photos, newest first");
});
