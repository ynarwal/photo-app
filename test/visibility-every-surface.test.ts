import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { EVENT_COLUMNS, type EventRow } from "../src/core/event";
import { challengesStatement, guestChallenges } from "../src/features/challenges/queries";
import { loadPage, type PageData } from "../src/features/event-page/queries";
import { listZipPhotos } from "../src/features/photo-files/queries";

// Pins today's rule on every surface, so a surface that drifts from the others fails here.
const TOKEN = "e7".repeat(16);
const VIEWER_ID = "77777777-0000-0000-0000-000000000001";
const OTHER_ID = "77777777-0000-0000-0000-000000000002";
const VIEWER = `guest_name=Vee; guest_id_${TOKEN}=${VIEWER_ID}`;

const OTHER_APPROVED = "77777777-aaaa-0000-0000-000000000001";
const OTHER_HELD = "77777777-aaaa-0000-0000-000000000002";
const OTHER_PENDING = "77777777-aaaa-0000-0000-000000000003";
const OWN_APPROVED = "77777777-aaaa-0000-0000-000000000004";
const OWN_PENDING = "77777777-aaaa-0000-0000-000000000005";

const PHOTOS = [
  { id: OTHER_APPROVED, name: "Otto", gid: OTHER_ID, approved: 1, held: 0 },
  { id: OTHER_HELD, name: "Otto", gid: OTHER_ID, approved: 1, held: 1 },
  { id: OTHER_PENDING, name: "Otto", gid: OTHER_ID, approved: 0, held: 0 },
  { id: OWN_APPROVED, name: "Vee", gid: VIEWER_ID, approved: 1, held: 0 },
  { id: OWN_PENDING, name: "Vee", gid: VIEWER_ID, approved: 0, held: 0 },
];

// A guest before the reveal: seesEveryone is false for them.
const EVERYONE = false;

let event: EventRow;
let page: PageData;

beforeAll(async () => {
  const day = 24 * 3600_000;
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, reveal_mode, reveal_at) VALUES ('vis@example.com', 'Hidden', '2026-06-01', ?, ?, 'at', ?) RETURNING id",
  )
    .bind(TOKEN, Date.now(), Date.now() + day)
    .first<{ id: number }>();
  const eventId = row!.id;
  const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, 'Dance floor', ?, 1) RETURNING id")
    .bind(eventId, Date.now())
    .first<{ id: number }>();
  for (const [i, photo] of PHOTOS.entries()) {
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved, held, album_id) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?, ?, ?)",
    )
      .bind(photo.id, eventId, photo.name, photo.gid, 1000 + i, photo.approved, photo.held, album!.id)
      .run();
    await env.PHOTOS.put(`events/${eventId}/${photo.id}/thumb`, new Uint8Array([1, 2, 3]));
  }
  event = (await env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = ?`).bind(eventId).first<EventRow>())!;
  page = await loadPage(env, event, { guestId: VIEWER_ID, name: "Vee", seesEveryone: EVERYONE }, { sort: "newest", by: "", mine: false, tab: null }, false, []);
});

async function get(path: string): Promise<Response> {
  return exports.default.fetch(`https://example.com/e/${TOKEN}${path}`, { headers: { cookie: VIEWER } });
}

describe("what a guest sees before the reveal, on every surface", () => {
  it("the grid shows only the guest's own photos, pending ones too", () => {
    expect(page.photos.map((p) => p.id).sort()).toEqual([OWN_APPROVED, OWN_PENDING]);
    expect(page.meta.total).toBe(2);
  });

  it("the slideshow feed shows only the guest's own approved photo", async () => {
    const res = await get("/slideshow/photos");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ids: string[]; revealed: boolean };
    expect(body.revealed).toBe(false);
    expect(body.ids).toEqual([OWN_APPROVED]);
  });

  it("the zip lists only the guest's own approved photo", async () => {
    const zip = await listZipPhotos(env, event.id, { everyone: EVERYONE, guestId: VIEWER_ID }, null);
    expect(zip.map((p) => p.id)).toEqual([OWN_APPROVED]);
  });

  it("a thumbnail URL serves the guest's own photos, pending ones too, and no one else's", async () => {
    const statuses: Record<string, number> = {};
    for (const photo of PHOTOS) statuses[photo.id] = (await get(`/photos/${photo.id}/thumb`)).status;
    expect(statuses).toEqual({
      [OTHER_APPROVED]: 404,
      [OTHER_HELD]: 404,
      [OTHER_PENDING]: 404,
      [OWN_APPROVED]: 200,
      [OWN_PENDING]: 200,
    });
  });

  it("the challenge count includes the guest's own pending photo", async () => {
    const result = await challengesStatement(env, event.id, VIEWER_ID, EVERYONE).all();
    const [challenge] = guestChallenges(result);
    expect(challenge).toMatchObject({ name: "Dance floor", photos: 2, done: 1 });
  });

  it("the guest page counts follow the grid, except the download count, which follows the zip", () => {
    expect(page.uploaders).toEqual([{ guest_name: "Vee", n: 2 }]);
    expect(page.ownCount).toBe(2);
    expect(page.download.n).toBe(1);
    expect(page.hasOthersPhotos).toBe(true);
    expect(page.hasPendingOthers).toBe(true);
  });

  it("differs between the grid and the zip for a guest's own pending photo: the grid shows it, the zip and slideshow leave it out", async () => {
    const zip = await listZipPhotos(env, event.id, { everyone: EVERYONE, guestId: VIEWER_ID }, null);
    const feed = (await (await get("/slideshow/photos")).json()) as { ids: string[] };
    expect(page.photos.map((p) => p.id)).toContain(OWN_PENDING);
    expect(zip.map((p) => p.id)).not.toContain(OWN_PENDING);
    expect(feed.ids).not.toContain(OWN_PENDING);
  });
});
