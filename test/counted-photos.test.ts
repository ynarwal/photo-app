import { expect, it } from "vitest";
import { countedPhotos } from "../src/core/counted-photos";
import { waitingLabel } from "../src/features/event-page/client/_new-photo-check";

it("counts photos in words", () => {
  expect(countedPhotos(0)).toBe("0 photos");
  expect(countedPhotos(1)).toBe("1 photo");
  expect(countedPhotos(1200)).toBe("1,200 photos");
  expect(countedPhotos(1, "new")).toBe("1 new photo");
});

it("names what is waiting in the new photos button", () => {
  const photo = { id: "a", name: "Ann", album: "" };
  expect(waitingLabel([photo])).toBe("1 new photo");
  expect(waitingLabel([photo, { ...photo, id: "b" }])).toBe("2 new photos");
});
