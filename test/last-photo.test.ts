import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { lastPhotoLine } from "../src/core/html";

const MINUTE = 60_000;
const NOW = 1_800_000_000_000;

describe("lastPhotoLine", () => {
  it("says just now inside the first minute", () => {
    expect(lastPhotoLine(NOW - 20_000, NOW)).toBe("Last photo just now");
  });

  it("counts minutes, hours and days", () => {
    expect(lastPhotoLine(NOW - 4 * MINUTE, NOW)).toBe("Last photo 4 min ago");
    expect(lastPhotoLine(NOW - 60 * MINUTE, NOW)).toBe("Last photo 1 hour ago");
    expect(lastPhotoLine(NOW - 5 * 60 * MINUTE, NOW)).toBe("Last photo 5 hours ago");
    expect(lastPhotoLine(NOW - 24 * 60 * MINUTE, NOW)).toBe("Last photo 1 day ago");
    expect(lastPhotoLine(NOW - 3 * 24 * 60 * MINUTE, NOW)).toBe("Last photo 3 days ago");
  });
});

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("host event page last photo line", () => {
  it("shows the line only when the event has photos", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-last"), "last@example.com", Date.now() + 3600_000)
      .run();
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('last@example.com', 'Last', '2027-01-01', 'lasttoken', ?, ?) RETURNING id")
      .bind(Date.now(), Date.now() + 86_400_000)
      .first<{ id: number }>();
    const get = async () => (await exports.default.fetch(`https://example.com/host/events/${event!.id}`, { headers: { cookie: "session=tok-last" } })).text();

    expect(await get()).not.toContain("Last photo");

    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES ('last-1', ?, 'Cleo', 'image/jpeg', ?, 1)")
      .bind(event!.id, Date.now() - 4 * MINUTE)
      .run();
    expect(await get()).toContain("Last photo 4 min ago");
  });
});
