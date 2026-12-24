import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { announcement, deleteQuestion, deletedNotice, goneNotice, kindOf, mayBeGone } from "../src/features/event-page/client/_media-words";

it("says who the photo is from and its position", () => {
  expect(announcement({ name: "Cleo", clipMs: null, place: 3, total: 12 })).toBe("Photo by Cleo, 3 of 12");
});

it("leaves the position out when the photo has none", () => {
  expect(announcement({ name: "Cleo", clipMs: null, place: 0, total: 12 })).toBe("Photo by Cleo");
});

it("says who a video is from, how long it is and its position among the photos", () => {
  expect(announcement({ name: "Ann", clipMs: 12_000, place: 3, total: 12 })).toBe("Video by Ann, 12 seconds, 3 of 12");
  expect(announcement({ name: "Ann", clipMs: 12_000, place: 0, total: 12 })).toBe("Video by Ann, 12 seconds");
});

it("tells a video from a photo by its tile", () => {
  expect(kindOf({ dataset: { clip: "9000" } })).toBe("video");
  expect(kindOf({ dataset: {} })).toBe("photo");
});

it("says what is deleted and who loses it", () => {
  expect(deleteQuestion("video", true)).toBe("Delete this video for everyone? This can’t be undone.");
  expect(deleteQuestion("video", false)).toBe("Delete your video? This can’t be undone.");
  expect(deleteQuestion("photo", true)).toBe("Delete this photo for everyone? This can’t be undone.");
  expect(deleteQuestion("photo", false)).toBe("Delete your photo? This can’t be undone.");
});

it("says what has gone when someone else deleted it", () => {
  expect(goneNotice("photo")).toBe("This photo has been deleted.");
  expect(goneNotice("video")).toBe("This video has been deleted.");
});

it("looks again only when an answer could mean the item is gone", () => {
  expect([403, 404].map(mayBeGone)).toEqual([true, true]);
  expect([204, 429, 500].map(mayBeGone)).toEqual([false, false, false]);
});

it("gives the viewer a status line outside the bar that hides", async () => {
  const token = "a7".repeat(16);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)").bind(token, Date.now()).run();
  const res = await exports.default.fetch(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
  const html = await res.text();
  const viewer = html.slice(html.indexOf('<dialog id="viewer"'));
  const status = viewer.indexOf('<p id="photo-announce" role="status"></p>');
  expect(status).toBeGreaterThan(0);
  expect(status).toBeLessThan(viewer.indexOf('<div id="viewer-bar">'));
});

it("says what was deleted", () => {
  expect(deletedNotice("photo")).toBe("Photo deleted");
  expect(deletedNotice("video")).toBe("Video deleted");
});
