import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { toHex } from "../src/core/event";
import type { ViewablePhoto } from "../src/features/photo-files";

// Every photo state, reveal setting and kind of visitor, asked over HTTP and compared with the rule written out again here.
const HOST_EMAIL = "all-states@example.com";
const SESSION = "all-states-session";
const VISITOR_ID = "99999999-0000-0000-0000-000000000001";
const SOMEONE_ELSE = "99999999-0000-0000-0000-000000000002";
const HOUR_MS = 3600_000;

const OWNERS = ["visitor", "someone else", "nobody", "someone else, with the visitor"] as const;
const VISITORS = ["host", "guest", "guest without an id"] as const;
const REVEALS = [
  { name: "now", mode: "now", at: null, revealed: true },
  { name: "an hour ago", mode: "at", at: Date.now() - HOUR_MS, revealed: true },
  { name: "in an hour", mode: "at", at: Date.now() + HOUR_MS, revealed: false },
  { name: "never", mode: "never", at: null, revealed: false },
  { name: "at no time", mode: "at", at: null, revealed: false },
];

type Visitor = (typeof VISITORS)[number];
type Photo = { number: number; approved: boolean; held: boolean; owner: (typeof OWNERS)[number] };
type Seen = { grid: number[]; arrived: number[]; slideshow: number[]; clips: number[]; zip: number[]; chosenZip: number[]; files: number[]; likers: number[]; comments: number[]; canLike: number[]; canComment: number[]; canReport: number[] };

const PHOTOS: Photo[] = [true, false]
  .flatMap((approved) => [true, false].flatMap((held) => OWNERS.map((owner) => ({ approved, held, owner }))))
  .map((photo, index) => ({ number: index + 1, ...photo }));

const tokenOf = (reveal: number) => `${reveal + 1}`.repeat(32);
// The zip names each file by the first 8 characters of its photo's id, so those hold the event and the photo.
const idOf = (reveal: number, photo: number) => `${reveal + 1}0000${String(photo).padStart(3, "0")}-0000-0000-0000-000000000000`;

function expected(visitor: Visitor, revealed: boolean): Seen {
  const isHost = visitor === "host";
  const seesEveryone = isHost || revealed;
  const isOwn = (photo: Photo) => visitor === "guest" && (photo.owner === "visitor" || photo.owner === "someone else, with the visitor");
  const pick = (rule: (photo: Photo) => boolean) => PHOTOS.filter(rule).map((photo) => photo.number);
  const grid = pick((photo) => isOwn(photo) || (seesEveryone && photo.approved && !photo.held));
  const screen = pick((photo) => photo.approved && (isOwn(photo) || (seesEveryone && !photo.held)));
  // The host reviews waiting and held photos, so their files open for the host even though the grid leaves them out.
  const files = isHost ? pick(() => true) : grid;
  return { grid, arrived: grid, slideshow: screen, clips: files, zip: screen, chosenZip: screen, files, likers: files, comments: files, canLike: files, canComment: files, canReport: files };
}

async function seen(reveal: number, visitor: Visitor): Promise<Seen> {
  const token = tokenOf(reveal);
  const cookie = { host: `session=${SESSION}`, guest: `guest_name=Vee; guest_id_${token}=${VISITOR_ID}`, "guest without an id": "guest_name=Vee" }[visitor];
  const get = (path: string) => exports.default.fetch(`https://example.com/e/${token}${path}`, { headers: { cookie } });
  const numbersIn = (text: string) => PHOTOS.map((photo) => photo.number).filter((number) => text.includes(idOf(reveal, number).slice(0, 8)));
  const listed = async (path: string) => {
    const response = await get(path);
    expect(response.status, path).toBe(200);
    return numbersIn(new TextDecoder("latin1").decode(await response.arrayBuffer()));
  };
  // Photos the visitor can't see answer 404, so nothing tells them apart from photos that don't exist.
  const found = async (path: string, init: RequestInit = {}) => {
    const statuses = await Promise.all(
      PHOTOS.map(async ({ number }) => {
        const response = await exports.default.fetch(`https://example.com/e/${token}/photos/${idOf(reveal, number)}/${path}`, { ...init, headers: { cookie } });
        await response.arrayBuffer();
        return { number, status: response.status };
      }),
    );
    expect(statuses.filter(({ status }) => status >= 500), path).toEqual([]);
    return statuses.filter(({ status }) => status !== 404).map(({ number }) => number);
  };
  const ids = PHOTOS.map((photo) => idOf(reveal, photo.number)).join(",");
  return {
    grid: await listed("?fragment=1"),
    arrived: await listed(`?fragment=1&ids=${ids}`),
    slideshow: await listed("/slideshow/photos"),
    clips: await found("clip"),
    zip: await listed("/photos.zip"),
    chosenZip: await listed(`/photos.zip?ids=${ids}`),
    files: await found("thumb"),
    likers: await found("like"),
    comments: await found("comments"),
    canLike: await found("like", { method: "POST" }),
    canComment: await found("comments", { method: "POST", body: JSON.stringify({ body: "Lovely" }) }),
    canReport: await found("report", { method: "POST" }),
  };
}

beforeAll(async () => {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + HOUR_MS).run();
  for (const [index, reveal] of REVEALS.entries()) {
    const event = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, reveal_mode, reveal_at) VALUES (?, 'States', '2026-06-01', ?, ?, ?, ?) RETURNING id",
    )
      .bind(HOST_EMAIL, tokenOf(index), Date.now(), reveal.mode, reveal.at)
      .first<{ id: number }>();
    for (const photo of PHOTOS) {
      const id = idOf(index, photo.number);
      const guestId = { visitor: VISITOR_ID, "someone else": SOMEONE_ELSE, nobody: null, "someone else, with the visitor": SOMEONE_ELSE }[photo.owner];
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved, held, duration_ms) VALUES (?, ?, 'Ann', ?, 'video/mp4', ?, ?, ?, 5000)")
        .bind(id, event!.id, guestId, 1000 + photo.number, photo.approved ? 1 : 0, photo.held ? 1 : 0)
        .run();
      if (photo.owner === "someone else, with the visitor") await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(id, VISITOR_ID).run();
      for (const kind of ["thumb", "original", "clip"]) await env.PHOTOS.put(`events/${event!.id}/${id}/${kind}`, new Uint8Array([1, 2, 3]));
    }
  }
});

describe.each(REVEALS.map((reveal, index) => ({ ...reveal, index })))("photos revealed $name", ({ index, revealed }) => {
  it.each(VISITORS)("show a %s what the rule allows on every surface, and nothing more", async (visitor) => {
    expect(await seen(index, visitor)).toEqual(expected(visitor, revealed));
  });
});

it("a photo query can't be given a photo nobody checked", () => {
  // @ts-expect-error Only viewablePhoto makes a ViewablePhoto. `npm run typecheck` fails here if plain fields become enough.
  const unchecked: ViewablePhoto = { eventId: 1, id: idOf(0, 1), contentType: "image/jpeg" };
  expect(unchecked).toBeDefined();
});
