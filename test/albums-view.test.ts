import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { cardView, viewInAddress, wholeEvent } from "../src/features/albums/client/_card-view";

const ORIGIN = "https://photos.example";
const TOKEN = "a1b0".repeat(8);
const OTHER_TOKEN = "a1b1".repeat(8);
const ANN = "00000000-0000-4000-8000-0000000000a1";
const photoId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let eventId: number;
let toasts: number;

async function makeEvent(token: string, reveal: string): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, reveal_mode) VALUES ('host@example.com', 'Albums', '2027-01-16', ?, 0, 9999999999999, ?) RETURNING id",
  )
    .bind(token, reveal)
    .first<{ id: number }>();
  return row!.id;
}

async function makeAlbum(event: number, name: string, position: number | null = null): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, 0, ?) RETURNING id").bind(event, name, position).first<{ id: number }>();
  return row!.id;
}

type Photo = { n: number; by: string; guest: string; album?: number; likes?: number; starred?: boolean; approved?: number; held?: number };

async function addPhoto(event: number, { n, by, guest, album, likes = 0, starred = false, approved = 1, held = 0 }: Photo): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, album_id, starred_at, approved, held) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?, ?, ?, ?)")
    .bind(photoId(n), event, by, guest, n, album ?? null, starred ? 1 : null, approved, held)
    .run();
  for (let i = 0; i < likes; i++) await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, 0)").bind(photoId(n), `fan ${i}`).run();
}

type Card = { show: string; ref: string; name: string; caption: string; prints: string[] };

async function shelf(token: string, guest: string): Promise<{ status: number; html: string; cards: Card[] }> {
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/albums`, { headers: { cookie: `guest_name=Ann; guest_id_${token}=${guest}` } });
  const html = await res.text();
  const cards = [...html.matchAll(/<button type="button" class="card" data-show="([^"]*)" data-ref="([^"]*)">(.*?)<\/button>/gs)].map((m) => ({
    show: m[1]!,
    ref: m[2]!,
    name: /class="name">([^<]*)</.exec(m[3]!)![1]!,
    caption: /class="n">(.*?)<\/span>/s.exec(m[3]!)![1]!,
    prints: [...m[3]!.matchAll(/photos\/([0-9a-f-]{36})\/thumb/g)].map((p) => p[1]!),
  }));
  return { status: res.status, html, cards };
}

beforeAll(async () => {
  eventId = await makeEvent(TOKEN, "now");
  toasts = await makeAlbum(eventId, "Toasts");
  await makeAlbum(eventId, "The cake", 1);
  await addPhoto(eventId, { n: 1, by: "Ann", guest: ANN, album: toasts });
  await addPhoto(eventId, { n: 2, by: "Ben", guest: "guest-ben", album: toasts, likes: 2 });
  await addPhoto(eventId, { n: 3, by: "Ben", guest: "guest-ben", album: toasts, likes: 1, starred: true });
  await addPhoto(eventId, { n: 4, by: "Ben", guest: "guest-ben", album: toasts });
  await addPhoto(eventId, { n: 5, by: "Cleo", guest: "guest-cleo", album: toasts, approved: 0 });
  await addPhoto(eventId, { n: 6, by: "Dan", guest: "guest-dan", album: toasts, held: 1, likes: 3 });

  const hidden = await makeEvent(OTHER_TOKEN, "never");
  const speeches = await makeAlbum(hidden, "Speeches");
  await addPhoto(hidden, { n: 11, by: "Ann", guest: ANN, album: speeches });
  await addPhoto(hidden, { n: 12, by: "Ben", guest: "guest-ben", album: speeches, likes: 4, starred: true });
});

describe("the albums view", () => {
  it("shows each album with its count and its three best-liked prints first", async () => {
    const { status, cards } = await shelf(TOKEN, ANN);
    expect(status).toBe(200);
    expect(cards[0]).toEqual({ show: "album", ref: String(toasts), name: "Toasts", caption: "4 photos", prints: [photoId(2), photoId(3), photoId(4)] });
  });

  it("names a challenge and says when an album is empty", async () => {
    const { cards } = await shelf(TOKEN, ANN);
    expect(cards[1]).toMatchObject({ name: "The cake", caption: "Challenge · 0 photos", prints: [] });
  });

  it("makes Highlights, Most liked and one card for each person, most photos first", async () => {
    const { cards } = await shelf(TOKEN, ANN);
    expect(cards.slice(2).map((card) => [card.show, card.ref, card.name, card.caption, card.prints[0]])).toEqual([
      ["highlights", "", "Highlights", "1 photo", photoId(3)],
      ["liked", "", "Most liked", "Most likes first", photoId(2)],
      ["person", "Ben", "Ben", "3 photos", photoId(2)],
      ["person", "Ann", "Ann", "1 photo", photoId(1)],
    ]);
  });

  it("never shows or counts photos waiting for the host", async () => {
    const { html } = await shelf(TOKEN, ANN);
    for (const hidden of [photoId(5), photoId(6), "Cleo", "Dan"]) expect(html).not.toContain(hidden);
  });

  it("shows a guest only their own photos before the reveal", async () => {
    const { html, cards } = await shelf(OTHER_TOKEN, ANN);
    expect(cards.map((card) => [card.name, card.caption, card.prints])).toEqual([
      ["Speeches", "1 photo", [photoId(11)]],
      ["Ann", "1 photo", [photoId(11)]],
    ]);
    expect(html).not.toContain(photoId(12));
    expect(html).not.toContain("Ben");
  });

  it("offers New album only to the host", async () => {
    expect((await shelf(TOKEN, ANN)).html).not.toContain("New album");
  });
});

describe("what a card asks the grid for", () => {
  it("drops earlier filters, so the grid matches the card", () => {
    expect(cardView("album", "7")).toEqual({ changes: { by: "", mine: "" }, album: "7" });
    expect(cardView("highlights", "")).toEqual({ changes: { by: "", mine: "" }, album: "starred" });
    expect(cardView("liked", "")).toEqual({ changes: { by: "", mine: "", sort: "liked" }, album: "" });
    expect(cardView("person", "Ben")).toEqual({ changes: { by: "Ben", mine: "" }, album: "" });
  });

  it("goes back to the whole event, and to the sort before Most liked", () => {
    expect(wholeEvent(null)).toEqual({ changes: { by: "", mine: "" }, album: "" });
    expect(wholeEvent("")).toEqual({ changes: { by: "", mine: "", sort: "" }, album: "" });
    expect(wholeEvent("oldest")).toEqual({ changes: { by: "", mine: "", sort: "oldest" }, album: "" });
  });

  it("reads the view Back or Forward landed on from the address", () => {
    expect(viewInAddress("", "")).toBeNull();
    expect(viewInAddress("", "#album-7")).toEqual({ changes: {}, album: "7" });
    expect(viewInAddress("?by=Ben", "")).toEqual({ changes: {}, album: "" });
  });
});
