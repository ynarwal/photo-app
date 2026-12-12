import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "d4".repeat(16);

async function page(cookie?: string) {
  const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: cookie ? { cookie } : {} });
  return res.text();
}

function tagWith(html: string, marker: string) {
  const tag = html.match(new RegExp(`<input[^>]*${marker}[^>]*>`));
  return tag ? tag[0] : "";
}

describe("phone keyboard hints", () => {
  it("sets them on the guest name, comment and email inputs", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("host@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .run();

    const asNewGuest = await page();
    const nameInput = tagWith(asNewGuest, 'name="name"');
    expect(nameInput).toContain('autocapitalize="words"');
    expect(nameInput).toContain('enterkeyhint="done"');

    const asGuest = await page("guest_name=Ann");
    expect(tagWith(asGuest, 'id="comment-input"')).toContain('enterkeyhint="send"');
    expect(tagWith(asGuest, 'type="email"')).toContain('autocapitalize="off"');
  });
});
