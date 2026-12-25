import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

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
    body.append("original", new File([imageBytes("image/jpeg", [9, 8, 7])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageBytes("image/jpeg", [1])], "t.jpg", { type: "image/jpeg" }));
    body.append("album", String(album!.id));

    const batch = vi.spyOn(env.DB, "batch");
    const response = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, {
      method: "POST",
      body,
      headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}` },
    });

    expect(response.status).toBe(201);
    const readBatches = batch.mock.calls.filter(([statements]) => statements.length === 3);
    expect(readBatches).toHaveLength(1);
  });
});

describe("upload writes", () => {
  it("writes a new photo and its uploader row in one batch", async () => {
    const token = "b".repeat(32);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const spy = vi.spyOn(env.DB, "batch");
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", [9, 9, 9])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    expect(res.status).toBe(201);
    const writesBatch = spy.mock.calls.find(([statements]) => statements.length === 2);
    expect(writesBatch).toBeDefined();
  });
});
