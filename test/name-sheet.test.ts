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

it("takes a name's first letter whole, even when it is made of several characters", async () => {
  const { nameInitial } = await import("../src/features/event-page/client/_name-sheet");
  expect(nameInitial("zoë", Intl.Segmenter)).toBe("Z");
  expect(nameInitial("👩‍👧 Ann", Intl.Segmenter)).toBe("👩‍👧");
  expect(nameInitial("", Intl.Segmenter)).toBe("");
});

it("still finds a first letter in a browser with no Intl.Segmenter", async () => {
  const { nameInitial } = await import("../src/features/event-page/client/_name-sheet");
  expect(nameInitial("zoë", undefined)).toBe("Z");
  expect(nameInitial("😀 Ann", undefined)).toBe("😀");
  expect(nameInitial("", undefined)).toBe("");
});
