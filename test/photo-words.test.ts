import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { announcement, DELETED_NOTICE, deleteQuestion, GONE_NOTICE, mayBeGone } from "../src/features/event-page/client/_photo-words";

it("says who the photo is from and its position", () => {
  expect(announcement({ name: "Cleo", place: 3, total: 12 })).toBe("Photo by Cleo, 3 of 12");
});

it("leaves the position out when the photo has none", () => {
  expect(announcement({ name: "Cleo", place: 0, total: 12 })).toBe("Photo by Cleo");
});

it("says what is deleted and who loses it", () => {
  expect(deleteQuestion(true)).toBe("Delete this photo for everyone? This can’t be undone.");
  expect(deleteQuestion(false)).toBe("Delete your photo? This can’t be undone.");
});

it("says what has gone when someone else deleted it", () => {
  expect(GONE_NOTICE).toBe("This photo has been deleted.");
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
  expect(DELETED_NOTICE).toBe("Photo deleted");
});
