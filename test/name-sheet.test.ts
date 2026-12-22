import { beforeAll, expect, it } from "vitest";

type NameSheet = typeof import("../src/features/event-page/client/_name-sheet");

let nameSubmitLabel: NameSheet["nameSubmitLabel"];

beforeAll(async () => {
  ({ nameSubmitLabel } = await import("../src/features/event-page/client/_name-sheet"));
});

it("says Choose photos when the photo picker opens next", () => {
  expect(nameSubmitLabel("open-photo-picker")).toBe("Choose photos");
});

it("says Save when nothing else opens next", () => {
  expect(nameSubmitLabel("carry-on")).toBe("Save");
});

it("mentions videos when the picker offers them", () => {
  expect(nameSubmitLabel("open-photo-picker", true)).toBe("Choose photos or videos");
  expect(nameSubmitLabel("carry-on", true)).toBe("Save");
});
