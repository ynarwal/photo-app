import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "c".repeat(32);

afterEach(() => vi.restoreAllMocks());

describe("upload reads", () => {
  it("runs the limit, album and duplicate reads in one batch", async () => {
    const event = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
      .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .first<{ id: number }>();
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'A', ?) RETURNING id")
      .bind(event!.id, Date.now())
      .first<{ id: number }>();

    const body = new FormData();
    body.append("original", new File([new Uint8Array([9, 8, 7])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([new Uint8Array([1])], "t.jpg", { type: "image/jpeg" }));
    body.append("album", String(album!.id));

    const batch = vi.spyOn(env.DB, "batch");
    const response = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, {
      method: "POST",
      body,
      headers: { cookie: "guest_name=Ann" },
    });

    expect(response.status).toBe(201);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]![0]).toHaveLength(3);
  });
});
