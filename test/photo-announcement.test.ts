import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { photoAnnouncement } from "../src/features/event-page/client/_photo-announcement";

it("says who the photo is from and its position", () => {
  expect(photoAnnouncement("Cleo", 3, 12)).toBe("Photo by Cleo, 3 of 12");
});

it("leaves the position out when the photo has none", () => {
  expect(photoAnnouncement("Cleo", 0, 12)).toBe("Photo by Cleo");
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
