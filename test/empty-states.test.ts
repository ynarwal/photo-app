import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const HOUR = 3600_000;
const EMPTY_TITLE = "<h2>No photos yet</h2>";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function addEvent(token: string, extra = "") {
  const row = await env.DB.prepare(`INSERT INTO events (host_email, name, event_date, share_token, created_at${extra ? ", " + extra.split("=")[0] : ""}) VALUES (?, ?, ?, ?, ?${extra ? ", ?" : ""}) RETURNING id`)
    .bind(...["empty@example.com", "Empty", "2026-08-01", token, Date.now(), ...(extra ? [extra.split("=")[1]] : [])])
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, id: string, guestId: string) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES (?, ?, 'Ann', ?, 'image/jpeg', ?, 1)")
    .bind(id, eventId, guestId, Date.now())
    .run();
}

const get = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } }).then((r) => r.text());

describe("empty event", () => {
  it("shows the title and shutter hint, and drops them once a photo exists", async () => {
    const token = "c1".repeat(16);
    const id = await addEvent(token);
    const empty = await get(`/e/${token}`, "guest_name=Zoe");
    expect(empty).toContain(EMPTY_TITLE);
    expect(empty).toContain("Tap the + button below to add the first one.");
    expect(empty).toContain('aria-label="0 photos">000</span>');

    await addPhoto(id, "ep1", "g1");
    const full = await get(`/e/${token}`, "guest_name=Zoe");
    expect(full).toContain(`<div id="empty" hidden>${EMPTY_TITLE}`);
    expect(empty).toContain(`<div id="empty">${EMPTY_TITLE}`);
    expect(full).not.toContain(`<div id="empty">${EMPTY_TITLE}`);
  });

  it("keeps the waiting message when another guest's photo awaits approval", async () => {
    const token = "c5".repeat(16);
    const id = await addEvent(token, "approval_required=1");
    await addPhoto(id, "ep5", "other");
    await env.DB.prepare("UPDATE photos SET approved = 0 WHERE id = 'ep5'").run();
    const page = await get(`/e/${token}`, "guest_name=Zoe");
    expect(page).toContain("Add your first photo");
    expect(page).not.toContain(EMPTY_TITLE);
  });

  it("keeps the waiting message when photos exist but the guest cannot see them", async () => {
    const token = "c2".repeat(16);
    const id = await addEvent(token, "reveal_mode=never");
    await addPhoto(id, "ep2", "other");
    const page = await get(`/e/${token}`, "guest_name=Zoe");
    expect(page).toContain("Add your first photo");
    expect(page).not.toContain(EMPTY_TITLE);
  });
});

describe("empty host event list", () => {
  it("shows the three-step path and a create button, gone once there is an event", async () => {
    const email = "newhost@example.com";
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("s-newhost"), email, Date.now() + HOUR)
      .run();
    const cookie = "session=s-newhost";
    const empty = await get("/host", cookie);
    expect(empty).toContain("Create an event.");
    expect(empty).toContain("Print the QR code.");
    expect(empty).toContain("Watch photos arrive.");
    expect(empty).toContain(`class="start" href="/host/new"`);

    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Mine', '2026-08-01', ?, ?)")
      .bind(email, "c3".repeat(16), Date.now())
      .run();
    const full = await get("/host", cookie);
    expect(full).not.toContain("Watch photos arrive.");
  });
});

describe("empty stats chart", () => {
  it("says charts fill in until the first upload, keeping the axis", async () => {
    const token = "c4".repeat(16);
    const id = await addEvent(token);
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("s-empty-stats"), "empty@example.com", Date.now() + HOUR)
      .run();
    const cookie = "session=s-empty-stats";
    const empty = await get(`/host/events/${id}/stats`, cookie);
    expect(empty).toContain("Charts fill in as guests upload.");
    expect(empty).toContain("00:00");

    await addPhoto(id, "ep4", "g1");
    const full = await get(`/host/events/${id}/stats`, cookie);
    expect(full).not.toContain("Charts fill in as guests upload.");
  });
});
