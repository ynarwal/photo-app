import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const NOTE = "Welcome to Mia's garden party, find us by the roses";
const photoOf = (token: string) => `cover-${token}`;

async function makeEvent(token: string, options: { protect?: boolean; inviteOnly?: boolean }) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, welcome_note, invite_only) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("join@example.com", "Garden Party", "2026-06-01", token, Date.now(), NOTE, options.inviteOnly ? 1 : 0)
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(photoOf(token), row!.id, "Ann", "image/jpeg", Date.now())
    .run();
  await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(photoOf(token), row!.id).run();
  if (options.protect) {
    await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y' WHERE id = ?").bind(row!.id).run();
  }
  return row!.id;
}

const postName = (token: string, name: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/name`, { method: "POST", body: new URLSearchParams({ name }) });

describe("join screen", () => {
  it("is the event's own page on an open event", async () => {
    const token = "c1".repeat(16);
    await makeEvent(token, {});
    const res = await postName(token, "");
    const text = await res.text();
    expect(res.status).toBe(400);
    expect(text).toContain("Please enter your name.");
    expect(text).toContain('<h1>Garden Party</h1>');
    expect(text).toContain('id="counter"');
    expect(text).toContain('aria-label="1 photo"');
    expect(text).toContain(`/e/${token}/photos/${photoOf(token)}/display`);
    expect(text).toContain("garden party, find us by the roses");
    expect(text).toContain(`action="/e/${token}/name"`);
    expect(text).toContain(">Join</button>");
  });

  it("shows only the band on the password screen", async () => {
    const token = "c2".repeat(16);
    await makeEvent(token, { protect: true });
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}`);
    const text = await res.text();
    expect(res.status).toBe(401);
    expect(text).toContain('<h1>Garden Party</h1>');
    expect(text).toContain('type="password"');
    expect(text).not.toContain(photoOf(token));
    expect(text).not.toContain("garden party, find us");
    expect(text).not.toContain('id="counter"');
    expect(text).not.toContain("1 photo");
    expect(text).not.toContain("/display");
  });

  it("shows nothing about the event on the invite-only email screen", async () => {
    const token = "c3".repeat(16);
    await makeEvent(token, { inviteOnly: true });
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}`);
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain('type="email"');
    expect(text).toContain('id="top"');
    expect(text).not.toContain("Garden Party");
    expect(text).not.toContain(photoOf(token));
    expect(text).not.toContain("garden party, find us");
    expect(text).not.toContain('id="counter"');
  });
});
