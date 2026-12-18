import { expect, it } from "vitest";
import { keyAction } from "../src/features/slideshow/client/_keys";

it("pauses on Space when nothing that uses Space has focus", () => {
  expect(keyAction(" ", "BODY")).toBe("toggle-pause");
  expect(keyAction(" ", "A")).toBe("toggle-pause");
});

it("leaves Space to a focused button or menu", () => {
  expect(keyAction(" ", "BUTTON")).toBe("none");
  expect(keyAction(" ", "SELECT")).toBe("none");
});

it("goes to the next photo on the right arrow, whatever has focus", () => {
  expect(keyAction("ArrowRight", "BODY")).toBe("next");
  expect(keyAction("ArrowRight", "BUTTON")).toBe("next");
  expect(keyAction("ArrowLeft", "BODY")).toBe("none");
});
