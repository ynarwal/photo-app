import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { photoFiles } from "../src/features/photo-files";

const ORIGIN = "https://example.com";
const TOKEN = "2c".repeat(16);
const OTHER_TOKEN = "3d".repeat(16);
const LOCKED_TOKEN = "4e".repeat(16);
const SESSION = "zip-link-host";
const ME = "11111111-1111-1111-1111-111111111111";
const HIDDEN = "aaaaaaa1-0000-0000-0000-000000000000";
const MINE = "aaaaaaa2-0000-0000-0000-000000000000";
const WAITING = "aaaaaaa3-0000-0000-0000-000000000000";
const ELSEWHERE = "aaaaaaa4-0000-0000-0000-000000000000";
const GUEST = `guest_name=Me; guest_id_${TOKEN}=${ME}`;
const HOUR_MS = 3600_000;

async function makeEvent(token: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('ziplink@example.com', 'Zip link', '2026-06-01', ?, ?, 'guests_25') RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, id: string, approved: number, guest: string | null) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?)").bind(id, eventId, Date.now(), approved, guest).run();
  await env.PHOTOS.put(`events/${eventId}/${id}/original`, `orig-${id}`);
}

beforeAll(async () => {
  const event = await makeEvent(TOKEN);
  await env.DB.prepare("UPDATE events SET reveal_mode = 'never' WHERE id = ?").bind(event).run();
  await addPhoto(event, HIDDEN, 1, null);
  await addPhoto(event, MINE, 1, ME);
  await addPhoto(event, WAITING, 0, ME);
  await env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES ('n1', ?, 'Ann', 'Lovely day', ?)").bind(event, Date.now()).run();
  await addPhoto(await makeEvent(OTHER_TOKEN), ELSEWHERE, 1, null);
  await makeEvent(LOCKED_TOKEN);
  await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y' WHERE share_token = ?").bind(LOCKED_TOKEN).run();
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'ziplink@example.com', ?)").bind(hash, Date.now() + HOUR_MS).run();
});

function ask(cookie: string, ids?: string[], token = TOKEN): Promise<Response> {
  const body = new FormData();
  if (ids) body.set("ids", ids.join(","));
  return exports.default.fetch(`${ORIGIN}/e/${token}/zip-link`, { method: "POST", headers: { cookie }, body });
}

async function linkFor(cookie: string, ids?: string[]): Promise<string> {
  const response = await ask(cookie, ids);
  expect(response.status).toBe(200);
  const url = await response.text();
  expect(url).toMatch(/^\/download\/[0-9a-f]{32}\.zip$/);
  return url;
}

// Opened without any cookie, the way the browser sheet opens it.
async function photosAt(url: string): Promise<string[]> {
  const response = await exports.default.fetch(ORIGIN + url);
  expect(response.headers.get("content-type")).toBe("application/zip");
  const zip = await response.text();
  return [HIDDEN, MINE, WAITING, ELSEWHERE, "Lovely day"].filter((part) => zip.includes(part === "Lovely day" ? part : `orig-${part}`));
}

describe("a zip link for the Home Screen app", () => {
  it("holds what the guest who asked may see, and nothing else", async () => {
    expect(await photosAt(await linkFor(GUEST))).toEqual([MINE]);
    expect(await photosAt(await linkFor("guest_name=Bo"))).toEqual([]);
  });

  it("holds only the chosen photos, and never another event's", async () => {
    expect(await photosAt(await linkFor(GUEST, [HIDDEN, MINE, WAITING, ELSEWHERE]))).toEqual([MINE]);
  });

  it("holds every photo and the guestbook for the host", async () => {
    expect(await photosAt(await linkFor(`session=${SESSION}`))).toEqual([HIDDEN, MINE, "Lovely day"]);
    expect(await photosAt(await linkFor(`session=${SESSION}`, [HIDDEN]))).toEqual([HIDDEN]);
  });

  it("refuses an empty choice, and a guest who hasn't entered the password", async () => {
    expect((await ask(GUEST, [])).status).toBe(400);
    expect((await ask("guest_name=Bo", undefined, LOCKED_TOKEN)).status).toBe(401);
  });

  it("stops working after ten minutes, and the nightly job then deletes it", async () => {
    const url = await linkFor(GUEST);
    const token = url.slice("/download/".length, -".zip".length);
    const row = await env.DB.prepare("SELECT expires_at FROM zip_links WHERE token = ?").bind(token).first<{ expires_at: number }>();
    expect(row!.expires_at - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000);
    await env.DB.prepare("UPDATE zip_links SET expires_at = ? WHERE token = ?").bind(Date.now() - 1, token).run();
    expect((await exports.default.fetch(ORIGIN + url)).status).toBe(404);
    const fresh = await linkFor(GUEST);
    await photoFiles.scheduled!(env);
    expect(await env.DB.prepare("SELECT token FROM zip_links WHERE token = ?").bind(token).first()).toBeNull();
    expect(await photosAt(fresh)).toEqual([MINE]);
  });

  it("stops working when the event expires", async () => {
    const url = await linkFor(GUEST);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE share_token = ?").bind(Date.now() - 1, TOKEN).run();
    expect((await exports.default.fetch(ORIGIN + url)).status).toBe(404);
  });
});
