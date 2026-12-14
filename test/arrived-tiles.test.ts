import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "a7".repeat(16);
const OTHER_TOKEN = "b7".repeat(16);
const PHOTO = "a7a7a7a7-0000-0000-0000-000000000001";
const OLDER = "a7a7a7a7-0000-0000-0000-000000000002";
const OTHER_PHOTO = "b7b7b7b7-0000-0000-0000-000000000001";
const ANN = `guest_name=Ann; guest_id_${TOKEN}=a1a1a1a1-0000-0000-0000-000000000001`;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(token: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('host@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function get(path: string, cookie: string): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
}

function tileOf(html: string, id: string): string {
  const tile = html.match(new RegExp(`<figure[^>]*><button[^>]*data-id="${id}"[\\s\\S]*?</figure>`));
  return tile?.[0] ?? "";
}

describe("tiles for photos that arrive in the browser", () => {
  it("are the same markup as the photo's tile in the full page", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'host@example.com', ?)").bind(await hash("s-arrived"), Date.now() + 3600_000).run();
    const id = await makeEvent(TOKEN);
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Dinner', 0) RETURNING id").bind(id).first<{ id: number }>();
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, taken_at, width, height, album_id, approved, starred_at) VALUES (?, ?, 'Ann', 'a1a1a1a1-0000-0000-0000-000000000001', 'image/jpeg', 2000, 1500, 400, 300, ?, 0, 5)",
    )
      .bind(PHOTO, id, album!.id)
      .run();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Bob', 'image/png', 1000)").bind(OLDER, id).run();
    await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Ann', 1)").bind(PHOTO).run();
    await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Bob', 'Nice', 1)").bind(PHOTO).run();

    const guestPage = await get(`/e/${TOKEN}`, ANN);
    const guestArrived = await get(`/e/${TOKEN}?fragment=1&ids=${PHOTO}`, ANN);
    const guestTile = tileOf(guestPage, PHOTO);
    for (const attribute of ["data-save-name", "data-pending", "data-mine", "data-starred", "data-taken", "data-w"]) expect(guestTile).toContain(attribute);
    expect(tileOf(guestArrived, PHOTO)).toBe(guestTile);
    expect(guestArrived).not.toContain(OLDER);

    const host = "session=s-arrived";
    const hostPage = await get(`/e/${TOKEN}`, host);
    const hostArrived = await get(`/e/${TOKEN}?fragment=1&ids=${OLDER},${PHOTO}`, host);
    const hostTile = tileOf(hostPage, OLDER);
    expect(hostTile).toContain('class="star"');
    expect(tileOf(hostArrived, OLDER)).toBe(hostTile);
  });

  it("never returns another event's photo", async () => {
    const other = await makeEvent(OTHER_TOKEN);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Cy', 'image/jpeg', 1)").bind(OTHER_PHOTO, other).run();
    const arrived = await get(`/e/${TOKEN}?fragment=1&ids=${OTHER_PHOTO}`, ANN);
    expect(arrived).not.toContain(OTHER_PHOTO);
  });
});
