import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

describe("upload writes", () => {
  it("writes a new photo and its uploader row in one batch", async () => {
    const token = "b".repeat(32);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const spy = vi.spyOn(env.DB, "batch");
    const body = new FormData();
    body.append("original", new File([new Uint8Array([9, 9, 9])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([new Uint8Array(5)], "t.jpg", { type: "image/jpeg" }));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: "guest_name=Zoe" } });
    expect(res.status).toBe(201);
    const writesBatch = spy.mock.calls.find(([statements]) => statements.length === 2);
    expect(writesBatch).toBeDefined();
  });
});
