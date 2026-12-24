import { expect, it } from "vitest";
import { LIKES_PER_PHOTO, PHOTOS, largeEvent } from "./large-event";
import { requestCountingRows } from "./rows-read";

const COMMENTS_PER_PHOTO = 1;
const ROWS_PER_PHOTO = 1 + LIKES_PER_PHOTO + COMMENTS_PER_PHOTO;

it("opens Albums reading each photo, like and comment about once", async () => {
  const { token, guestCookie } = await largeEvent();
  const page = await requestCountingRows(`http://localhost:8787/e/${token}/albums`, { cookie: guestCookie });
  expect(page.status).toBe(200);
  expect(page.body).toContain("Most liked");
  expect(page.body).toContain("The album");
  expect(page.rowsRead).toBeLessThan(PHOTOS * ROWS_PER_PHOTO * 2);
});
