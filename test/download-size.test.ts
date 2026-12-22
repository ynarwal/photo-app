import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { UNKNOWN_PHOTO_BYTES, downloadSummary, formatBytes } from "../src/core/zip";

const ORIGIN = "https://example.com";
const MB = 1024 * 1024;

describe("download summary", () => {
  it("formats counts and sizes", () => {
    expect(downloadSummary(1, MB)).toBe("1 photo, about 1 MB");
    expect(downloadSummary(2, MB, 2)).toBe("2 videos, about 1 MB");
    expect(downloadSummary(5, MB, 2)).toBe("5 photos and videos, about 1 MB");
    expect(downloadSummary(214, 1.3 * 1024 * MB)).toBe("214 photos, about 1.3 GB");
    expect(formatBytes(10)).toBe("1 MB");
  });

  it("sums the stored sizes on the event page, counting old photos as a default size", async () => {
    const token = "e5".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('sz@example.com', 'Sz', '2026-06-01', ?, ?)")
      .bind(token, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    const insert = env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)");
    await env.DB.batch([insert.bind("s1", event!.id, 1, 100 * MB), insert.bind("s2", event!.id, 2, 200 * MB), insert.bind("s3", event!.id, 3, null)]);

    const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } })).text();
    const expected = downloadSummary(3, 300 * MB + UNKNOWN_PHOTO_BYTES);
    expect(expected).toBe("3 photos, about 303 MB");
    expect(html).toContain(expected);
    expect(html).toMatch(/id="download-wifi"[^>]*hidden/);
  });

  it("suggests wifi above 500 MB", async () => {
    const token = "e6".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('sz@example.com', 'Sz2', '2026-06-01', ?, ?)")
      .bind(token, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes) VALUES ('s4', ?, 'Ann', 'image/jpeg', 1, ?)")
      .bind(event!.id, 600 * MB)
      .run();
    const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } })).text();
    expect(html).toContain("1 photo, about 600 MB");
    expect(html).not.toMatch(/id="download-wifi"[^>]*hidden/);
  });
});
