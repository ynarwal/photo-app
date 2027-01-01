import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/features/expiry";

const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.restoreAllMocks());

describe("zip link in warning emails", () => {
  it("puts a working zip link for the event in both warnings", async () => {
    const now = Date.now();
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, ?, ?, ?, ?, 'guests_25') RETURNING id")
      .bind("warnzip@example.com", "Warn zip", "2026-06-01", "w".repeat(32), now - 61 * DAY)
      .first<{ id: number }>();
    const photoId = "a1a1a1a1-0000-0000-0000-000000000009";
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(photoId, row!.id, "g", "image/jpeg", now)
      .run();
    await env.PHOTOS.put(`events/${row!.id}/${photoId}/original`, "warn-bytes");

    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await runExpiry(env, now);
    await runExpiry(env, now + 20 * DAY);
    expect(spy).toHaveBeenCalledTimes(2);

    const links = spy.mock.calls.map((call) => /http:\/\/localhost:8787\/download\/\S+\.zip/.exec(JSON.parse(String(call[1]!.body)).text)![0]);
    expect(links[1]).toBe(links[0]);
    spy.mockRestore();

    const zip = await exports.default.fetch(links[0]!);
    expect(zip.status).toBe(200);
    expect(zip.headers.get("content-type")).toBe("application/zip");
  });
});
