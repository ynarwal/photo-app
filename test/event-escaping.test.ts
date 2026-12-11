import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const EVIL = "<script>alert(1)</script>";
const ESCAPED = "&#60;script&#62;alert(1)&#60;/script&#62;";

describe("guest names on the event page", () => {
  it("are escaped in the grid, the viewer and the filter", async () => {
    const token = "e5".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, 'image/jpeg', ?)")
      .bind("evil-photo", event!.id, EVIL, 1000)
      .run();

    const res = await exports.default.fetch(`https://example.com/e/${token}?by=${encodeURIComponent(EVIL)}`, { headers: { cookie: "guest_name=Zoe" } });
    const page = await res.text();

    expect(page).not.toContain(EVIL);
    expect(page).toContain(`data-name="${ESCAPED}"`);
    expect(page).toContain(`alt="Photo by ${ESCAPED}"`);
    expect(page).toContain(`value="${ESCAPED}" checked> ${ESCAPED}`);
    expect(page).toContain(`By ${ESCAPED} ×`);
  });
});
