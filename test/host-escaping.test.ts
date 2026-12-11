import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const EVIL = "<script>alert(1)</script>";
const ESCAPED = "&#60;script&#62;alert(1)&#60;/script&#62;";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("event names on the host pages", () => {
  it("are escaped on the event page, the print cards and the event list", async () => {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("evil@example.com", EVIL, "2026-06-01", "d7".repeat(16), Date.now())
      .first<{ id: number }>();
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-evil"), "evil@example.com", Date.now() + 3600_000)
      .run();
    const get = async (path: string) => (await exports.default.fetch(`https://example.com${path}`, { headers: { cookie: "session=tok-evil" } })).text();

    for (const path of [`/host/events/${event!.id}`, `/host/events/${event!.id}/cards`, "/host"]) {
      const page = await get(path);
      expect(page).not.toContain(EVIL);
      expect(page).toContain(ESCAPED);
    }
  });
});
