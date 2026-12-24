import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { guestIdSetCookie } from "../src/core/event";
import { hashToken } from "../src/core/host-session";

const HOST = "albums-output@example.com";
const ANN = "00000000-0000-4000-8000-0000000000a1";
const ZOE = "00000000-0000-4000-8000-0000000000a2";
const TOKEN = "a1b2".repeat(8);
const NO_LIKES_TOKEN = "a1b3".repeat(8);
const photoId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Photo = { n: number; by: string; guest?: string; at?: number; album?: number; guestLikes?: number; nameLikes?: number; starred?: boolean; approved?: 0 | 1; held?: 0 | 1 };

async function makeEvent(token: string, likesEnabled: 0 | 1): Promise<{ event: number; toasts: number }> {
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, likes_enabled) VALUES (?, 'Albums', '2027-01-16', ?, 0, 9999999999999, ?) RETURNING id",
  ).bind(HOST, token, likesEnabled).first<{ id: number }>();
  const toasts = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Toasts', 0) RETURNING id").bind(event!.id).first<{ id: number }>();
  return { event: event!.id, toasts: toasts!.id };
}

async function addPhotos(event: number, photos: Photo[]): Promise<void> {
  const likers = (count: number) => Array.from({ length: count }, (_, i) => `fan ${i}`);
  await env.DB.batch(photos.flatMap(({ n, by, guest = `guest-${by}`, at = n, album = null, guestLikes = 0, nameLikes = 0, starred = false, approved = 1, held = 0 }) => [
    env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, album_id, starred_at, approved, held) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?, ?, ?, ?)")
      .bind(photoId(n), event, by, guest, at, album, starred ? 1 : null, approved, held),
    ...likers(guestLikes).map((fan) => env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, 'Fan', 0)").bind(photoId(n), fan)),
    ...likers(nameLikes).map((fan) => env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, 0)").bind(photoId(n), fan)),
  ]));
}

type Card = [name: string, caption: string, ...prints: number[]];

async function open(token: string, cookie: string): Promise<{ html: string; cards: Card[] }> {
  const res = await exports.default.fetch(`https://photos.example/e/${token}/albums`, { headers: { cookie } });
  const html = await res.text();
  const cards = [...html.matchAll(/<button type="button" class="card".*?<\/button>/gs)].map(([card]): Card => [
    /class="name">([^<]*)</.exec(card)![1]!,
    /class="n">(.*?)<\/span>/s.exec(card)![1]!,
    ...[...card.matchAll(/photos\/([0-9a-f-]{36})\/thumb/g)].map((print) => Number(print[1]!.slice(-12))),
  ]);
  return { html, cards };
}

const guest = (token: string, id: string) => `guest_name=Someone; ${guestIdSetCookie(token, id).split(";")[0]}`;
const HOST_COOKIE = "session=albums-output";

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, 9999999999999)").bind(await hashToken("albums-output"), HOST).run();
  const { event, toasts } = await makeEvent(TOKEN, 1);
  await addPhotos(event, [
    { n: 1, by: "Ann", guest: ANN, album: toasts, guestLikes: 1 },
    { n: 2, by: "Ben", album: toasts, guestLikes: 1, nameLikes: 2, starred: true },
    { n: 3, by: "Ben", album: toasts, nameLikes: 1 },
    { n: 5, by: "Ben", at: 50, album: toasts },
    { n: 4, by: "Ben", at: 50, album: toasts },
    { n: 6, by: "Ann", guest: ANN, album: toasts, guestLikes: 5, starred: true, approved: 0 },
    { n: 7, by: "Cleo", album: toasts, guestLikes: 9, approved: 0 },
    { n: 8, by: "Dan", album: toasts, guestLikes: 9, starred: true, held: 1 },
    { n: 9, by: "Guest 10", at: 60 },
    { n: 10, by: "Guest 9", at: 61 },
  ]);
  await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(photoId(8), ZOE).run();
  const quiet = await makeEvent(NO_LIKES_TOKEN, 0);
  await addPhotos(quiet.event, [{ n: 21, by: "Ann", album: quiet.toasts, guestLikes: 4 }, { n: 22, by: "Ann", album: quiet.toasts }]);
});

describe("the albums view's cards", () => {
  const PEOPLE_AFTER_ANN: Card[] = [["Guest 9", "1 photo", 10], ["Guest 10", "1 photo", 9]];

  it("show the host shared photos only, best liked first, then newest, then by id", async () => {
    const { html, cards } = await open(TOKEN, HOST_COOKIE);
    expect(cards).toEqual([
      ["Toasts", "5 photos", 2, 3, 1],
      ["Highlights", "1 photo", 2],
      ["Most liked", "Most likes first", 2, 3, 1],
      ["Ben", "4 photos", 2],
      ["Ann", "1 photo", 1],
      ...PEOPLE_AFTER_ANN,
    ]);
    expect(html).toContain("New album");
  });

  it("add a guest's own photo that waits for the host, with its likes and highlight", async () => {
    const { html, cards } = await open(TOKEN, guest(TOKEN, ANN));
    expect(cards).toEqual([
      ["Toasts", "6 photos", 6, 2, 3],
      ["Highlights", "2 photos", 6, 2],
      ["Most liked", "Most likes first", 6, 2, 3],
      ["Ben", "4 photos", 2],
      ["Ann", "2 photos", 6],
      ...PEOPLE_AFTER_ANN,
    ]);
    expect(html).not.toContain("New album");
  });

  it("add a held photo for a guest who uploaded it too", async () => {
    const { cards } = await open(TOKEN, guest(TOKEN, ZOE));
    expect(cards.map(([name, caption, first]) => [name, caption, first])).toEqual([
      ["Toasts", "6 photos", 8],
      ["Highlights", "2 photos", 8],
      ["Most liked", "Most likes first", 8],
      ["Ben", "4 photos", 2],
      ["Ann", "1 photo", 1],
      ["Dan", "1 photo", 8],
      ...PEOPLE_AFTER_ANN,
    ]);
  });

  it("show the newest first and no Most liked when the host turned likes off", async () => {
    expect((await open(NO_LIKES_TOKEN, HOST_COOKIE)).cards).toEqual([["Toasts", "2 photos", 22, 21], ["Ann", "2 photos", 22]]);
  });
});

describe("the made album on the albums view", () => {
  it("leaves out a guest's own photo that waits for the host, so it says the same as the album page", async () => {
    const token = "a1b4".repeat(8);
    const { event } = await makeEvent(token, 1);
    await addPhotos(event, [
      ...Array.from({ length: 12 }, (_, i): Photo => ({ n: 100 + i, by: `Guest ${i % 3}`, at: 1000 + i })),
      { n: 130, by: "Ann", guest: ANN, at: 2000, guestLikes: 9, approved: 0 },
    ]);
    const madeAlbum = async (cookie: string) => /<a[^>]*href="[^"]*\/album".*?<\/a>/s.exec((await open(token, cookie)).html)?.[0];
    expect(await madeAlbum(guest(token, ANN))).toContain("photos");
    expect(await madeAlbum(guest(token, ANN))).toBe(await madeAlbum(HOST_COOKIE));
  });
});
