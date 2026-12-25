import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";
import coverPicker from "../src/features/host-event-page/client/dom/cover-picker.ts?raw";

const ORIGIN = "https://example.com";
const TOKEN = "e7".repeat(16);
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("host thumbnails", () => {
  it("lazy-loads and async-decodes the review list thumbnails", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("s-lazy"), "lazy@example.com", Date.now() + 3600_000)
      .run();
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, approval_required) VALUES (?, ?, ?, ?, ?, 1) RETURNING id")
      .bind("lazy@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .first<{ id: number }>();
    const body = new FormData();
    body.append("original", jpeg(7));
    body.append("thumb", jpeg(3));
    await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}` } });

    const res = await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}`, { headers: { cookie: "session=s-lazy" } });
    const html = await res.text();
    const thumbs = html.match(/<img[^>]*\/thumb"[^>]*>/g) ?? [];
    const reviewThumbs = thumbs.filter((tag) => tag.includes("alt=\"\""));
    expect(reviewThumbs.length).toBeGreaterThan(0);
    for (const tag of reviewThumbs) {
      expect(tag).toContain('loading="lazy"');
      expect(tag).toContain('decoding="async"');
    }
  });

  it("lazy-loads and async-decodes the cover picker thumbnails", () => {
    expect(coverPicker).toContain('img.loading = "lazy"');
    expect(coverPicker).toContain('img.decoding = "async"');
  });
});
