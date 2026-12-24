import { expect, it } from "vitest";
import { GUESTS, LIKES_PER_PHOTO, PHOTOS, largeEvent } from "./large-event";
import { requestCountingRows } from "./rows-read";

it.each(["", "/guest-page", "/settings"])("opens the host's page %s without reading every like and comment", async (path) => {
  const { id, hostCookie } = await largeEvent();
  const page = await requestCountingRows(`http://localhost:8787/host/events/${id}${path}`, { cookie: hostCookie });
  expect(page.status).toBe(200);
  expect(page.body).toMatch(/1,?000/);
  expect(page.rowsRead).toBeLessThan(PHOTOS * LIKES_PER_PHOTO);
});

it("still counts the guests on Share, and the likes and comments on Stats", async () => {
  const { id, hostCookie } = await largeEvent();
  const share = await requestCountingRows(`http://localhost:8787/host/events/${id}`, { cookie: hostCookie });
  expect(share.body).toContain(`${GUESTS} of 100 guests`);
  const stats = await requestCountingRows(`http://localhost:8787/host/events/${id}/stats`, { cookie: hostCookie });
  expect(stats.body).toContain("5,000");
  expect(stats.body).toContain("1,000");
});
