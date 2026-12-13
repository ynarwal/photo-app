import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const TOKEN = "e5".repeat(16);

describe("slideshow photo list", () => {
  it("includes w and h when the size is known and leaves them out otherwise", async () => {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("sizes@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .first<{ id: number }>();
    const insert = (id: string, at: number, width: number | null, height: number | null) =>
      env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, width, height) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?)").bind(id, event!.id, at, width, height).run();
    await insert("known", 1, 300, 400);
    await insert("unknown", 2, null, null);

    const res = await exports.default.fetch(`https://example.com/e/${TOKEN}/slideshow/photos`);
    const body = (await res.json()) as { photos: Record<string, unknown>[] };
    expect(body.photos.find((p) => p.id === "known")).toMatchObject({ w: 300, h: 400 });
    const unknown = body.photos.find((p) => p.id === "unknown")!;
    expect(unknown).not.toHaveProperty("w");
    expect(unknown).not.toHaveProperty("h");
  });
});
