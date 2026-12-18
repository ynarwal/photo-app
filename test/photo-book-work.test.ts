import { expect, it } from "vitest";
import type { BookPhoto } from "../src/features/photo-book/chapters";
import { composeBook } from "../src/features/photo-book/compose";

const PHOTOS = 600;
const GUESTS = 200;
const MAX_LOOKS_PER_PHOTO = 10;

it("makes the album without going through every photo again for each guest", () => {
  let looks = 0;
  const photos = Array.from({ length: PHOTOS }, (_, n): BookPhoto => ({
    id: `p${n}`,
    get guest() {
      looks += 1;
      return `Guest ${n % GUESTS}`;
    },
    takenAt: n * 30_000,
    likes: n % 5,
    comments: 0,
    isStarred: false,
    width: 4000,
    height: 3000,
  }));

  expect(composeBook(photos, null)?.people).toHaveLength(GUESTS);
  expect(looks).toBeLessThan(PHOTOS * MAX_LOOKS_PER_PHOTO);
});
