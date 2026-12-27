import { expect, it } from "vitest";
import { refusalMessage } from "../src/features/event-page/client/_refusal";

const file = (name: string, type: string, bytes = 1) => new File([new Uint8Array(bytes)], name, { type });

it("lets photos through, and a HEIC whose type the browser doesn't know", () => {
  expect(refusalMessage(file("a.jpg", "image/jpeg", 10), 10)).toBeNull();
  expect(refusalMessage(file("a.HEIC", ""), 10)).toBeNull();
});

it("says why a file can't be shared", () => {
  expect(refusalMessage(file("a.pdf", "application/pdf"), 10)).toBe("a.pdf isn’t a photo, so it can’t be shared.");
  expect(refusalMessage(file("a.mov", "video/quicktime"), 10)).toBe("a.mov isn’t a photo, so it can’t be shared.");
  expect(refusalMessage(file("a.xyz", ""), 10)).toBe("This browser can’t open a.xyz. Try again from your phone’s camera roll.");
  expect(refusalMessage(file("a.jpg", "image/jpeg", 11), 10)).toBe("a.jpg is over 25 MB, which is too big to share.");
});
