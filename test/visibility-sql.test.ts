import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { approvedVisibleSql, gridVisibleSql, othersSharedSql, SHARED_SQL } from "../src/core/reveal";
import { photosSinceDigest, starredPhotos, type Subscriber } from "../src/features/expiry/queries";

const VIEWER_ID = "88888888-0000-0000-0000-000000000001";
const OTHER_ID = "88888888-0000-0000-0000-000000000002";

const OTHER_APPROVED = "88888888-aaaa-0000-0000-000000000001";
const OTHER_HELD = "88888888-aaaa-0000-0000-000000000002";
const OTHER_PENDING = "88888888-aaaa-0000-0000-000000000003";
const OWN_APPROVED = "88888888-aaaa-0000-0000-000000000004";
const OWN_PENDING = "88888888-aaaa-0000-0000-000000000005";
const OWN_HELD = "88888888-aaaa-0000-0000-000000000006";
const CO_UPLOADED = "88888888-aaaa-0000-0000-000000000007";

const PHOTOS = [
  { id: OTHER_APPROVED, gid: OTHER_ID, approved: 1, held: 0 },
  { id: OTHER_HELD, gid: OTHER_ID, approved: 1, held: 1 },
  { id: OTHER_PENDING, gid: OTHER_ID, approved: 0, held: 0 },
  { id: OWN_APPROVED, gid: VIEWER_ID, approved: 1, held: 0 },
  { id: OWN_PENDING, gid: VIEWER_ID, approved: 0, held: 0 },
  { id: OWN_HELD, gid: VIEWER_ID, approved: 1, held: 1 },
  { id: CO_UPLOADED, gid: OTHER_ID, approved: 1, held: 1 },
];

let eventId: number;

beforeAll(async () => {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('sql@example.com', 'Rule', '2026-06-01', ?, ?) RETURNING id",
  )
    .bind("e8".repeat(16), Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
  for (const [i, photo] of PHOTOS.entries()) {
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved, held) VALUES (?, ?, 'Guest', ?, 'image/jpeg', ?, ?, ?)",
    )
      .bind(photo.id, eventId, photo.gid, 1000 + i, photo.approved, photo.held)
      .run();
  }
  await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(CO_UPLOADED, VIEWER_ID).run();
});

// Placeholders deliberately out of order, so a fragment that ignores its arguments binds the wrong values.
async function visible(fragment: string, everyone: boolean): Promise<string[]> {
  const rows = await env.DB.prepare(`SELECT id FROM photos WHERE event_id = ?1 AND ${fragment} ORDER BY id`)
    .bind(eventId, VIEWER_ID, everyone ? 1 : 0)
    .all<{ id: string }>();
  return rows.results.map((r) => r.id);
}

describe("the photo visibility rule", () => {
  it("the grid shows only own photos, added or co-uploaded, pending and held too, before the guest sees everyone", async () => {
    expect(await visible(gridVisibleSql("?3", "?2"), false)).toEqual([OWN_APPROVED, OWN_PENDING, OWN_HELD, CO_UPLOADED].sort());
  });

  it("the grid adds approved, unheld photos of others once the guest sees everyone", async () => {
    expect(await visible(gridVisibleSql("?3", "?2"), true)).toEqual([OTHER_APPROVED, OWN_APPROVED, OWN_PENDING, OWN_HELD, CO_UPLOADED].sort());
  });

  it("the approved shape leaves out pending photos, own ones too", async () => {
    expect(await visible(approvedVisibleSql("?3", "?2"), false)).toEqual([OWN_APPROVED, OWN_HELD, CO_UPLOADED].sort());
    expect(await visible(approvedVisibleSql("?3", "?2"), true)).toEqual([OTHER_APPROVED, OWN_APPROVED, OWN_HELD, CO_UPLOADED].sort());
  });

  it("shared photos are approved and not held, whoever added them", async () => {
    const rows = await env.DB.prepare(`SELECT id FROM photos WHERE event_id = ? AND ${SHARED_SQL} ORDER BY id`)
      .bind(eventId)
      .all<{ id: string }>();
    expect(rows.results.map((r) => r.id)).toEqual([OTHER_APPROVED, OWN_APPROVED].sort());
  });

  it("the digest and recap mail only shared photos, never pending or held ones", async () => {
    await env.DB.prepare("UPDATE photos SET starred_at = 1 WHERE event_id = ?").bind(eventId).run();
    const sub = await env.DB.prepare(
      "INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'd@example.com', ?, 0, 0) RETURNING id",
    )
      .bind(eventId, "d8".repeat(16))
      .first<{ id: number }>();
    const subscriber: Subscriber = {
      site_origin: null,
      site_id: null,
      site_theme: null,
      id: sub!.id,
      email: "d@example.com",
      token: "d8".repeat(16),
      last_sent_at: 0,
      event_id: eventId,
      name: "Rule",
      share_token: "e8".repeat(16),
      protected: 0,
    };
    const digest = (await photosSinceDigest(env, subscriber)).map((r) => r.id).sort();
    const recap = (await starredPhotos(env, eventId)).map((r) => r.id).sort();
    expect(digest).toEqual([OTHER_APPROVED, OWN_APPROVED].sort());
    expect(recap).toEqual([OTHER_APPROVED, OWN_APPROVED].sort());
  });

  it("others' shared photos are approved, unheld and neither added nor co-uploaded by the guest", async () => {
    const rows = await env.DB.prepare(`SELECT id FROM photos WHERE event_id = ?2 AND ${othersSharedSql("?1")} ORDER BY id`)
      .bind(VIEWER_ID, eventId)
      .all<{ id: string }>();
    expect(rows.results.map((r) => r.id)).toEqual([OTHER_APPROVED]);
  });

  it("others' shared photos include a photo with no guest id", async () => {
    const rows = await env.DB.prepare(`SELECT ${othersSharedSql("?1")} AS shared FROM (SELECT 'x' AS id, NULL AS guest_id, 1 AS approved, 0 AS held, NULL AS duration_ms)`)
      .bind(VIEWER_ID)
      .first<{ shared: number }>();
    expect(rows!.shared).toBe(1);
  });
});
