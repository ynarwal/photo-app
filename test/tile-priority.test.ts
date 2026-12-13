import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const TOKEN = "8".repeat(32);

describe("tile loading priority", () => {
  it("loads the first screen eagerly and the rest lazily", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    for (let i = 1; i <= 13; i++) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)")
        .bind(`8-${i}`, event!.id, 1000 - i)
        .run();
    }

    const res = await exports.default.fetch(`https://example.com/e/${TOKEN}?fragment=1`);
    const body = await res.text();
    const imgTag = (n: number) => body.match(new RegExp(`<img[^>]*photos/8-${n}/thumb[^>]*>`))![0];

    expect(imgTag(1)).toContain('loading="eager"');
    expect(imgTag(1)).toContain('fetchpriority="high"');
    expect(imgTag(7)).toContain('loading="eager"');
    expect(imgTag(7)).not.toContain("fetchpriority");
    expect(imgTag(13)).toContain('loading="lazy"');
    expect(imgTag(13)).not.toContain("fetchpriority");
  });
});
