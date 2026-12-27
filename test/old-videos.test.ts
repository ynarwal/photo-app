import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { findEmailCover } from "../src/core/email-cover/queries";
import { hashToken, type OwnedEvent } from "../src/core/host-session";
import { findEvent, findHostEvents } from "../src/core/queries";
import { findSite } from "../src/features/admin/queries";
import { challengesStatement, guestChallenges } from "../src/features/challenges/queries";
import { dueSummaries, photosSinceDigest, starredPhotos, type Subscriber } from "../src/features/expiry/queries";
import { loadPageData } from "../src/features/host-event-page/queries";
import { dueNotifications } from "../src/features/notifications/queries";
import { holdRoom } from "../src/features/photo-files/pending/queries";
import { viewablePhoto } from "../src/features/photo-files/queries";
import { locatedPhotos, locatedPhotosStatement } from "../src/features/photo-map/queries";
import { approveAll, reviewLists, reviewListsStatement } from "../src/features/photo-review/queries";
import { planPageStatement, storedPhotos } from "../src/features/plans/host-page/queries";
import { claimPhotoLimitEmail } from "../src/features/plans/photo-limit/queries";
import { eventStats } from "../src/features/stats/queries";
import worker, { runExpiry } from "../src/index";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const HOST_EMAIL = "old-videos@example.com";
const HOST = "session=old-videos-session";
const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB = "bbbbbbbb-2222-2222-2222-222222222222";
const FILE_KINDS = ["original", "thumb", "display", "clip"];
const FULL = 2_500;

let token = "";
let eventId = 0;
let photo = "";
let video = "";
let waitingVideo = "";
let viewers: Record<string, string> = {};

async function call(path: string, cookie: string, init: RequestInit = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request<unknown, IncomingRequestCfProperties>(`https://example.com${path}`, { ...init, redirect: "manual", headers: { cookie } } as RequestInit<IncomingRequestCfProperties>), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function read(path: string, cookie: string): Promise<string> {
  const response = await call(path, cookie);
  expect(response.status, path).toBe(200);
  return new TextDecoder("latin1").decode(await response.arrayBuffer());
}

async function add(columns: Record<string, string | number | null>): Promise<string> {
  const id = crypto.randomUUID();
  const row = { id, event_id: eventId, guest_name: "Ann", guest_id: ANN, content_type: "video/mp4", created_at: 1000, original_bytes: 5000, duration_ms: 9000, ...columns };
  const names = Object.keys(row);
  await env.DB.prepare(`INSERT INTO photos (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
  for (const kind of FILE_KINDS) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, new Uint8Array([1, 2, 3]));
  return id;
}

async function fill(photos: number): Promise<void> {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'old-' || ?1 || '-' || i, ?1, 'Cleo', 'image/jpeg', 1 FROM n`,
  ).bind(eventId, photos).run();
}

function upload(bytes: number): Promise<Response> {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", bytes)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return call(`/e/${token}/photos`, viewers.guest!, { method: "POST", body });
}

const videoFiles = async () => (await env.PHOTOS.list({ prefix: `events/${eventId}/${video}/` })).objects.length;

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("old-videos-session"), HOST_EMAIL, Date.now() + 3600_000).run();
});

// Videos can't be added any more. An event that took one before then still stores it until the event expires.
beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, 'guests_25') RETURNING id")
    .bind(HOST_EMAIL, token, Date.now())
    .first<{ id: number }>();
  eventId = event!.id;
  viewers = {
    host: HOST,
    uploader: `guest_name=Ann; ${await signedGuestCookie(token, ANN)}`,
    guest: `guest_name=Bob; ${await signedGuestCookie(token, BOB)}`,
  };
  photo = await add({ content_type: "image/jpeg", duration_ms: null });
  video = await add({ created_at: 2000 });
  waitingVideo = await add({ created_at: 3000, approved: 0 });
});

describe.each(["host", "uploader", "guest"])("a video from when events took them, for the %s", (viewer) => {
  it("is listed nowhere", async () => {
    const lists = ["", "?fragment=1", `?fragment=1&ids=${photo},${video},${waitingVideo}`, "/slideshow/photos", "/photos.zip", `/photos.zip?ids=${photo},${video},${waitingVideo}`];
    for (const path of lists) {
      const page = await read(`/e/${token}${path}`, viewers[viewer]!);
      expect(page, path).toContain(photo.slice(0, 8));
      expect(page, path).not.toContain(video.slice(0, 8));
      expect(page, path).not.toContain(waitingVideo.slice(0, 8));
    }
  });

  it("isn't counted", async () => {
    const page = await read(`/e/${token}`, viewers[viewer]!);
    expect(page).toMatch(/id="counter" role="img" aria-label="1 photo"/);
    expect(page).toContain("1 photo, about 1 MB");
  });

  it.each([...FILE_KINDS, "comments", "like"])("has no %s to open", async (kind) => {
    expect((await call(`/e/${token}/photos/${video}/${kind}`, viewers[viewer]!)).status).toBe(404);
    expect((await call(`/e/${token}/photos/${waitingVideo}/${kind}`, viewers[viewer]!)).status).toBe(404);
  });
});

describe("a video from when events took them", () => {
  it("is neither shown nor counted on the host's pages, even when reported or chosen as the cover", async () => {
    await env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at) VALUES (?, ?, 1)").bind(video, BOB).run();
    await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(video, eventId).run();
    for (const path of ["", "/settings", "/stats", "/edit", "/cover-photos"]) {
      const page = await read(`/host/events/${eventId}${path}`, HOST);
      expect(page, path).not.toContain(video);
      expect(page, path).not.toContain(waitingVideo);
    }
    expect(await read(`/host/events/${eventId}/edit`, HOST)).toContain("<strong>1 photo</strong> will be deleted for good.");
    expect(await read("/host", HOST)).toContain("<span>1 photo</span>");
  });

  it("takes no room from the photos the event holds", async () => {
    await fill(FULL - 2);
    expect((await upload(100)).status).toBe(201);
    expect((await upload(101)).status).toBe(403);
  });

  it("takes no room from the ten photos an event holds before its day", async () => {
    await env.DB.prepare("UPDATE events SET event_date = '2099-06-01' WHERE id = ?").bind(eventId).run();
    await fill(8);
    expect((await upload(100)).status).toBe(201);
    expect((await upload(101)).status).toBe(403);
  });

  it("takes no room from a photo sent straight to storage", async () => {
    const pending = { id: crypto.randomUUID(), event_id: eventId, guest_id: BOB, content_type: "image/jpeg", album_id: null, width: null, height: null, taken_at: null, latitude: null, longitude: null };
    const limits = { room: { limit: 2, since: 0 }, guestId: BOB, perHour: 100 };
    expect((await holdRoom(env, pending, limits)).isHeld).toBe(true);
    expect((await holdRoom(env, { ...pending, id: crypto.randomUUID() }, limits)).isHeld).toBe(false);
  });

  it("doesn't bring the email about running out of room any closer", async () => {
    expect(await claimPhotoLimitEmail(env, eventId, "guests_25", 2)).toBeNull();
    expect(await claimPhotoLimitEmail(env, eventId, "guests_25", 1)).toMatchObject({ id: eventId });
  });

  it("can't be opened when the request didn't read the photo with its event", async () => {
    const event = (await findEvent(token, env))!;
    const request = new Request(`https://example.com/e/${token}`, { headers: { cookie: viewers.uploader! } });
    expect(await viewablePhoto(request, env, event, photo)).toMatchObject({ id: photo });
    expect(await viewablePhoto(request, env, event, video)).toBeNull();
  });

  it("isn't among the photos a guest is told they added", async () => {
    await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(video, BOB).run();
    expect(await read(`/e/${token}`, viewers.guest!)).toMatch(/<span id="me-count" hidden[^>]*>0<\/span>/);
    expect(await read(`/e/${token}`, viewers.uploader!)).toContain('<span id="me-count">1</span>');
  });

  it("doesn't tell a guest that photos are waiting for the host", async () => {
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(photo).run();
    expect(await read(`/e/${token}`, viewers.guest!)).toContain("<h2>No photos yet</h2>");
  });

  it("doesn't finish a challenge", async () => {
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, 'The cake', 1, 1) RETURNING id").bind(eventId).first<{ id: number }>();
    await env.DB.prepare("UPDATE photos SET album_id = ? WHERE id = ?").bind(album!.id, video).run();
    expect(guestChallenges(await challengesStatement(env, eventId, ANN, false).run())).toEqual([{ id: album!.id, name: "The cake", photos: 0, done: 0 }]);
  });

  it("isn't counted on the host's location and plan pages", async () => {
    await env.DB.prepare("UPDATE photos SET latitude = 1, longitude = 1 WHERE id = ?").bind(video).run();
    expect(locatedPhotos(await locatedPhotosStatement(env, eventId).run())).toEqual({ total: 1, located: 0 });
    expect(storedPhotos(await planPageStatement(env, eventId, HOST_EMAIL, "guests_25").run())).toBe(1);
  });

  it("is neither counted nor used as the cover on the host's list of events", async () => {
    const listing = async () => (await findHostEvents(env, await hashToken("old-videos-session"))).find(({ id }) => id === eventId);
    await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(video, eventId).run();
    expect(await listing()).toMatchObject({ photo_count: 1, waiting_count: 0, cover_id: photo });
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(photo).run();
    expect(await listing()).toMatchObject({ photo_count: 0, waiting_count: 0, cover_id: null });
  });

  it("isn't counted on the host's event page, or put up for review there", async () => {
    await env.DB.prepare("UPDATE photos SET held = 1 WHERE id = ?").bind(video).run();
    expect(await loadPageData(env, { id: eventId } as OwnedEvent, [])).toMatchObject({ lastPhotoAt: 1000, counts: { photos: 1 }, storedPhotos: 1 });
    expect(reviewLists(await reviewListsStatement(env, eventId).run())).toEqual({ pending: [], held: [], reported: [] });
    await approveAll(env, eventId, "all");
    expect(await env.DB.prepare("SELECT approved FROM photos WHERE id = ?").bind(waitingVideo).first("approved")).toBe(0);
  });

  it("isn't counted in the host's stats, and neither are its likes and comments", async () => {
    await env.DB.prepare("INSERT INTO guest_opens (event_id, guest_id, opened_at) VALUES (?, ?, 1)").bind(eventId, BOB).run();
    await env.DB.prepare("UPDATE photos SET guest_id = ? WHERE id = ?").bind(BOB, video).run();
    await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Cleo', 1)").bind(video).run();
    await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, 'Bob', 1)").bind(video, BOB).run();
    await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Bob', 'Lovely', 1)").bind(video).run();
    const stats = await eventStats(env, eventId);
    expect(stats).toMatchObject({ photos: 1, likes: 0, comments: 0, medianFirstUploadMs: null, top: [{ name: "Ann", photos: 1 }] });
    expect(stats.hours.reduce((sum, n) => sum + n, 0)).toBe(1);
  });

  it("isn't counted in the host's notifications or in the summary sent after the event", async () => {
    const eventDay = Date.parse("2026-06-01");
    await env.DB.batch([
      env.DB.prepare("UPDATE events SET created_at = 1, expires_at = ? WHERE id = ?").bind(eventDay + 90 * 24 * 3600_000, eventId),
      env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, 1)").bind(eventId, ANN),
      env.DB.prepare("INSERT INTO push_subscriptions (event_id, email, endpoint, p256dh, auth, created_at, notified_at) VALUES (?, ?, ?, 'key', 'auth', 1, 1)").bind(eventId, HOST_EMAIL, `https://push.example.com/${eventId}`),
    ]);
    const later = eventDay + 3 * 24 * 3600_000;
    const isThisEvent = (row: { id?: number; eventId?: number }) => (row.eventId ?? row.id) === eventId;
    expect((await dueNotifications(env, later, later, 100)).filter(isThisEvent)).toMatchObject([{ photos: 1, waiting: 0 }]);
    expect((await dueSummaries(env, later)).filter(isThisEvent)).toMatchObject([{ photos: 1, waiting: 0 }]);
  });

  it("isn't pictured in an email", async () => {
    await env.DB.batch([
      env.DB.prepare("UPDATE photos SET starred_at = 1, width = 1600, height = 900 WHERE event_id = ?").bind(eventId),
      env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(video, eventId),
    ]);
    const subscriber = { id: 0, event_id: eventId, last_sent_at: 0 } as Subscriber;
    expect(await photosSinceDigest(env, subscriber)).toEqual([{ id: photo }]);
    expect(await starredPhotos(env, eventId)).toEqual([{ id: photo }]);
    expect(await findEmailCover(env, eventId)).toBeNull();
    await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(photo, eventId).run();
    expect(await findEmailCover(env, eventId)).toMatchObject({ id: photo });
  });

  it("isn't counted on the admin page of the company that holds the event", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, 1) RETURNING id").bind(`Company ${eventId}`).first<{ id: number }>();
    await env.DB.prepare("UPDATE events SET site_id = ? WHERE id = ?").bind(site!.id, eventId).run();
    expect((await findSite(env, site!.id))!.events).toMatchObject([{ id: eventId, photos: 1 }]);
  });

  it("goes with all its files when the host deletes every photo from that guest", async () => {
    expect(await videoFiles()).toBe(FILE_KINDS.length);
    expect((await call(`/e/${token}/photos/delete-by`, HOST, { method: "POST", body: JSON.stringify({ name: "Ann" }) })).status).toBe(200);
    expect(await videoFiles()).toBe(0);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
  });

  it("goes with all its files when its event expires", async () => {
    await env.DB.prepare("UPDATE events SET expires_at = 1 WHERE id = ?").bind(eventId).run();
    await runExpiry(env);
    expect(await videoFiles()).toBe(0);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
  });
});
