import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PASSWORD_MAX } from "../src/core/event";
import { EVENT_NAME_MAX } from "../src/features/host-home/new-event";

const ORIGIN = "https://example.com";
const EMAIL = "malformed@example.com";
const HOST = "session=s-malformed";

async function addEvent() {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("s-malformed"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, EMAIL, Date.now() + 3600_000).run();
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, just_me, approval_required, flag_photos, faces_enabled, photo_map, invite_only, welcome_note, kit_line, checklist_done, password_hash, password_salt) VALUES (?, 'Kept', '2026-06-01', ?, ?, 'guests_50', 1, 1, 1, 1, 1, 1, 'Hello', 'Scan me', 'kit', 'hash', 'salt') RETURNING id",
  )
    .bind(EMAIL, crypto.randomUUID().replaceAll("-", ""), Date.now())
    .first<{ id: number }>();
  return row!.id;
}

const eventRow = (id: number) => env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first();

function post(id: number, path: string, body: BodyInit, headers: Record<string, string> = {}) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/${path}`, { method: "POST", redirect: "manual", headers: { cookie: HOST, ...headers }, body });
}

afterEach(() => vi.restoreAllMocks());

describe("a host setting sent as something other than a form", () => {
  it.each(["just-me", "likes", "comments", "approval", "flag-photos", "faces", "photo-map", "invite-only", "details", "checklist", "welcome", "password", "kit-line", "wrapper", "reveal", "challenges"])(
    "is refused and leaves the event as it was: %s",
    async (path) => {
      const id = await addEvent();
      const before = await eventRow(id);
      expect((await post(id, path, "not a form", { "content-type": "text/plain" })).status).toBe(400);
      expect(await eventRow(id)).toEqual(before);
    },
  );
});

describe("a host setting that is too long", () => {
  it.each([
    ["details", { name: "n".repeat(EVENT_NAME_MAX + 1), date: "2026-07-01" }, `The event name must be ${EVENT_NAME_MAX} characters or fewer.`],
    ["password", { protect: "1", password: "p".repeat(PASSWORD_MAX + 1) }, `The password must be ${PASSWORD_MAX} characters or fewer.`],
  ])("is refused and leaves the event as it was: %s", async (path, fields, message) => {
    const id = await addEvent();
    const before = await eventRow(id);
    const refused = await post(id, path, new URLSearchParams(fields));
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe(message);
    expect(await eventRow(id)).toEqual(before);
  });
});

it("tells the host when the download link couldn't be emailed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 500 }));
  const refused = await post(await addEvent(), "download-link", "");
  expect(refused.status).toBe(502);
  expect(await refused.text()).toBe("We couldn’t send the email. Please try again.");
});

describe("a guest page action sent as something other than JSON", () => {
  it("is refused and changes nothing", async () => {
    const eventId = await addEvent();
    await env.DB.prepare("UPDATE events SET just_me = 0 WHERE id = ?").bind(eventId).run();
    const { share_token: token } = (await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(eventId).first<{ share_token: string }>())!;
    const albumId = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Speeches', 1) RETURNING id").bind(eventId).first<number>("id");
    const photoId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, album_id) VALUES (?, ?, 'Ann', 'image/jpeg', 1, ?)").bind(photoId, eventId, albumId).run();
    const rows = async () => ({
      albums: (await env.DB.prepare("SELECT * FROM albums WHERE event_id = ?").bind(eventId).all()).results,
      photos: (await env.DB.prepare("SELECT * FROM photos WHERE event_id = ?").bind(eventId).all()).results,
      comments: (await env.DB.prepare("SELECT * FROM comments WHERE photo_id = ?").bind(photoId).all()).results,
      notes: (await env.DB.prepare("SELECT * FROM guestbook WHERE event_id = ?").bind(eventId).all()).results,
    });
    const before = await rows();
    for (const path of ["albums", `albums/${albumId}/rename`, `photos/${photoId}/album`, `photos/${photoId}/comments`, "photos/delete", "photos/delete-by", "photos/known", "guestbook"]) {
      for (const body of ["{not json", "null", '"text"', "{}"]) {
        const refused = await exports.default.fetch(`${ORIGIN}/e/${token}/${path}`, { method: "POST", headers: { cookie: HOST, "content-type": "application/json" }, body });
        expect(refused.status, `${path} sent ${body}`).toBe(400);
      }
    }
    expect(await rows()).toEqual(before);
  });
});
