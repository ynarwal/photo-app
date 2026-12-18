import { expect, it } from "vitest";
import { linkedPhotoId, LOOKUP_PAGE_SIZE, photoLink } from "../src/features/event-page/client/_photo-link";
import { PAGE_SIZE, PAGE_SIZE_MAX, parseLimit } from "../src/features/event-page/page";

const PHOTO_ID = "00000000-0000-4000-8000-0000000004b0";
const EVENT_URL = "https://example.com/e/abc";

it("reads back the photo id from the link it made", () => {
  const link = photoLink(EVENT_URL, PHOTO_ID);
  expect(link).toBe(`${EVENT_URL}#photo-${PHOTO_ID}`);
  expect(linkedPhotoId(new URL(link).hash)).toBe(PHOTO_ID);
});

it("finds no photo in other links", () => {
  for (const hash of ["", "#album-3", "#top"]) expect(linkedPhotoId(hash)).toBeNull();
});

it("looks for the oldest of 1,200 photos in four requests, each a size the server allows", () => {
  expect(parseLimit(String(LOOKUP_PAGE_SIZE))).toBe(LOOKUP_PAGE_SIZE);
  expect(LOOKUP_PAGE_SIZE).toBeLessThan(PAGE_SIZE_MAX);
  expect(Math.ceil((1200 - PAGE_SIZE) / LOOKUP_PAGE_SIZE)).toBe(4);
});
