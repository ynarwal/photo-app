import { expect, it } from "vitest";
import { parseUnsent, UNSENT_VERSION } from "../src/features/event-page/client/_unsent";

const file = new File(["photo"], "a.jpg", { type: "image/jpeg" });
const copies = { original: new Blob(["o"]), originalName: "a.jpg", thumb: new Blob(["t"]), display: new Blob(["d"]) };
const prepared = { ...copies, width: 4000, height: 3000 };

it("reads back a current entry with its copies", () => {
  const entry = parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file, album: "Dance", prepared });
  expect(entry).toEqual({ id: 3, token: "tok", file, album: "Dance", sharesLocation: false, prepared, photoId: null });
});

it("reads back an entry saved before its copies were made", () => {
  const entry = parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file, album: "" });
  expect(entry?.prepared).toBeNull();
  expect(entry?.file).toBe(file);
});

it("drops copies saved without width and height so the photo is prepared again", () => {
  const entry = parseUnsent({ id: 3, token: "tok", file, album: "", prepared: copies });
  expect(entry).toEqual({ id: 3, token: "tok", file, album: "", sharesLocation: false, prepared: null, photoId: null });
});

it("drops copies of an entry with no version even when their shape matches", () => {
  const entry = parseUnsent({ id: 3, token: "tok", file, album: "", prepared });
  expect(entry?.prepared).toBeNull();
});

it("drops copies whose shape does not match", () => {
  const broken = [{ ...prepared, width: "4000" }, { ...prepared, thumb: "t" }, { ...prepared, height: 0 }, "copies"];
  for (const value of broken) {
    expect(parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file, album: "", prepared: value })?.prepared).toBeNull();
  }
});

it("skips entries that can't be sent at all", () => {
  expect(parseUnsent(null)).toBeNull();
  expect(parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", album: "" })).toBeNull();
  expect(parseUnsent({ v: UNSENT_VERSION, id: 3, file, album: "" })).toBeNull();
  expect(parseUnsent({ v: UNSENT_VERSION, token: "tok", file, album: "" })).toBeNull();
});

it("treats a missing album as no album", () => {
  expect(parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file })?.album).toBe("");
});

it("keeps whether the page said it saves locations when the photo was picked, and takes a missing answer as no", () => {
  const entry = { v: UNSENT_VERSION, id: 3, token: "tok", file, album: "" };
  expect(parseUnsent({ ...entry, sharesLocation: true })?.sharesLocation).toBe(true);
  expect(parseUnsent(entry)?.sharesLocation).toBe(false);
  expect(parseUnsent({ ...entry, sharesLocation: "true" })?.sharesLocation).toBe(false);
});

it("keeps the id of a photo already in the event, from a record of this version or one saved before photo ids were kept", () => {
  const photoId = "0b9f0c3e-1111-4222-8333-444455556666";
  expect(parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file, album: "", prepared, photoId })).toMatchObject({ photoId, prepared });
  expect(parseUnsent({ id: 3, token: "tok", file, album: "", photoId })?.photoId).toBe(photoId);
  expect(parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file, album: "", prepared })?.photoId).toBeNull();
});

it("ignores a stored photo id that isn't one, so it never ends up in a link", () => {
  for (const photoId of ["../../other", 42, "0B9F0C3E-1111-4222-8333-444455556666", ""]) {
    expect(parseUnsent({ v: UNSENT_VERSION, id: 3, token: "tok", file, album: "", photoId })?.photoId).toBeNull();
  }
});
