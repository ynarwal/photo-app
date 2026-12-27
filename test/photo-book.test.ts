import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { chaptersOf, type BookPhoto } from "../src/features/photo-book/chapters";
import { loadBookPhotos } from "../src/features/photo-book/queries";
import { burst, composeBook, photosOn, pickEvenly, sameMoment } from "../src/features/photo-book/compose";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = Date.UTC(2027, 0, 16, 14, 0);

function photo(id: string, minutes: number | null, more: Partial<BookPhoto> = {}): BookPhoto {
  return { id, guest: "Ann", takenAt: minutes === null ? null : START + minutes * MINUTE, likes: 0, comments: 0, isStarred: false, width: 1200, height: 900, ...more };
}
const run = (name: string, count: number, from: number, every = 2) => Array.from({ length: count }, (_, i) => photo(`${name}${i}`, from + i * every));
const ids = (photos: BookPhoto[]) => photos.map((it) => it.id);

describe("chapters", () => {
  it("start where the day paused, and name the busiest one", () => {
    const photos = [...run("a", 4, 0, 5), ...run("b", 4, 120, 8), ...run("c", 12, 240, 1), ...run("d", 4, 400, 5)];
    expect(chaptersOf(photos).map((it) => [it.title, it.photos.length])).toEqual([
      ["How it began", 4],
      ["Getting going", 4],
      ["In full swing", 12],
      ["The last of it", 4],
    ]);
  });

  it("are days when nights fall between the photos", () => {
    const photos = [...run("a", 5, 0), ...run("b", 5, 120), ...run("c", 5, 24 * 60)];
    expect(chaptersOf(photos).map((it) => [it.title, it.photos.length])).toEqual([
      ["The first day", 10],
      ["The second day", 5],
    ]);
  });

  it("are never thinner than three photos", () => {
    expect(chaptersOf([...run("a", 6, 0), ...run("b", 1, 300), ...run("c", 6, 600)]).map((it) => it.photos.length)).toEqual([7, 6]);
  });

  it("keep photos without a camera time apart, and make one chapter when none has it", () => {
    const untimed = [photo("x", null), photo("y", null)];
    expect(chaptersOf([...run("a", 4, 0), ...untimed]).map((it) => it.title)).toEqual(["How it went", "Also from everyone"]);
    expect(chaptersOf(untimed)).toEqual([{ title: "How it went", photos: untimed }]);
  });
});

describe("pages", () => {
  it("find one minute that three or more people photographed, with one photo each", () => {
    const moment = [photo("ann", 10), photo("ben", 10.2, { guest: "Ben" }), photo("ben-loved", 10.4, { guest: "Ben", likes: 3 }), photo("cleo", 10.8, { guest: "Cleo" })];
    const found = sameMoment([photo("early", 0), ...moment, photo("late", 30)])!;
    expect(ids(found.photos).sort()).toEqual(["ann", "ben-loved", "cleo"]);
    const crowd = Array.from({ length: 6 }, (_, i) => photo(`c${i}`, 10, { guest: `Guest ${i}` }));
    expect(sameMoment(crowd)).toMatchObject({ guests: 6, photos: { length: 4 } });
    expect(sameMoment([photo("ann", 10), photo("ben", 10.2, { guest: "Ben" })])).toBeNull();
  });

  it("find one person's burst, and not photos minutes apart", () => {
    expect(ids(burst([photo("a", 0), photo("b", 0.1), photo("c", 0.2)])!)).toEqual(["a", "b", "c"]);
    expect(burst(run("a", 5, 0, 2))).toBeNull();
  });

  it("choose the best photo from each part of a long chapter", () => {
    const photos = run("a", 12, 0).map((it, i) => (i % 4 === 2 ? { ...it, likes: 1 } : it));
    expect(ids(pickEvenly(photos, 3))).toEqual(["a2", "a6", "a10"]);
  });
});

describe("the made album", () => {
  it("waits for eight photos", () => {
    expect(composeBook(run("a", 7, 0), null)).toBeNull();
    expect(composeBook(run("a", 8, 0), null)?.photos).toBe(8);
  });

  it("uses the host's cover, and never shows a photo twice in its chapters and favourites", () => {
    const photos = run("a", 60, 0, 3).map((it, i) => ({ ...it, likes: i % 9 === 0 ? i : 0, guest: ["Ann", "Ben", "Cleo"][i % 3]! }));
    const book = composeBook(photos, "a7")!;
    const shown = [book.cover, ...book.chapters.flatMap((chapter) => chapter.pages.flatMap(photosOn)), ...book.favourites];
    expect(book.cover.id).toBe("a7");
    expect(new Set(shown).size).toBe(shown.length);
    expect(ids(book.favourites)).toEqual(["a54", "a45", "a36", "a27", "a18"]);
    expect(book.people.map((it) => it.guest).sort()).toEqual(["Ann", "Ben", "Cleo"]);
  });

  it("is the same every time for the same photos", () => {
    const photos = run("a", 40, 0, 7);
    expect(composeBook(photos, null)).toEqual(composeBook(photos, null));
  });
});

describe("GET /e/:token/album", () => {
  const ANN = "00000000-0000-4000-8000-0000000000a1";
  const OPEN = "b00c".repeat(8);
  const SECRET = "b00d".repeat(8);
  const photoId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  async function makeEvent(token: string, reveal: string, from: number): Promise<void> {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, reveal_mode) VALUES ('host@example.com', 'Book <party>', date('now'), ?, 0, 9999999999999, ?) RETURNING id")
      .bind(token, reveal)
      .first<{ id: number }>();
    for (let i = 0; i < 12; i++) {
      const isAnns = i < 2;
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, taken_at, approved, held) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?, ?, ?)")
        .bind(photoId(from + i), event!.id, isAnns ? "Ann" : "Ben", isAnns ? ANN : "ben", i, START + i * HOUR, i === 10 ? 0 : 1, i === 11 ? 1 : 0)
        .run();
    }
  }
  async function album(token: string): Promise<string> {
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/album`, { headers: { cookie: `guest_name=Ann; guest_id_${token}=${ANN}` } });
    expect(res.status).toBe(200);
    return res.text();
  }
  const ORIGIN = "https://photos.example";

  beforeAll(async () => {
    await makeEvent(OPEN, "now", 100);
    await makeEvent(SECRET, "never", 200);
  });

  it("is made from the event's photos, without those waiting for the host", async () => {
    const page = await album(OPEN);
    expect(page).toContain("10 photos");
    expect(page).toContain("Book &#60;party&#62;");
    expect(page).not.toContain(photoId(110));
    expect(page).not.toContain(photoId(111));
    for (let i = 0; i < 12; i++) expect(page).not.toContain(photoId(200 + i));
  });

  it("shows nobody else's photos before the reveal", async () => {
    const page = await album(SECRET);
    expect(page).toContain("There are 2 photos you can see so far");
    expect(page).not.toContain("Ben");
    for (let i = 2; i < 12; i++) expect(page).not.toContain(photoId(200 + i));
  });

  it("says when the album opens while a reveal hides everyone's photos, without saying how many there are", async () => {
    const token = "b00e".repeat(8);
    const revealAt = Date.UTC(2099, 5, 1, 18, 30);
    await makeEvent(token, "at", 300);
    await env.DB.prepare("UPDATE events SET reveal_at = ? WHERE share_token = ?").bind(revealAt, token).run();
    const ben = await exports.default.fetch(`${ORIGIN}/e/${token}/album`, { headers: { cookie: `guest_name=Cleo; guest_id_${token}=00000000-0000-4000-8000-0000000000c3` } });
    for (const page of [await album(token), await ben.text()]) {
      expect(page).toContain("The album opens with everyone’s photos");
      expect(page).toMatch(/They appear <time datetime="2099-06-01T18:30:00.000Z"[^>]*>/);
      expect(page).toMatch(/\/assets\/reveal\./);
      expect(page).toContain("Add photos");
      expect(page).not.toMatch(/\b\d+ photos?\b/);
      expect(page).not.toContain("Ben");
    }
  });

  it("says there are no photos yet instead of counting to nought", async () => {
    const token = "b00f".repeat(8);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('host@example.com', 'Empty party', date('now'), ?, 0, 9999999999999)").bind(token).run();
    const open = await album(token);
    expect(open).toContain("No photos yet");
    expect(open).toContain("from everyone’s photos once there are 8");
    expect(open).not.toContain("0 photos");
  });

  it("doesn't tell a guest with no photos that there are none when only the host sees them all", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${SECRET}/album`, { headers: { cookie: "guest_name=Cleo" } })).text();
    expect(page).toContain("No album yet");
    expect(page).toContain("The hosts are collecting everyone’s photos. Yours make an album here once there are 8.");
    expect(page).not.toContain("No photos yet");
    expect(page).not.toMatch(/\b\d+ photos?\b/);
    expect(page).not.toContain("Ben");
  });

  it("never asks a guest to add photos to an event only its host adds to", async () => {
    const token = "b010".repeat(8);
    await makeEvent(token, "now", 400);
    await env.DB.batch([
      env.DB.prepare("UPDATE events SET just_me = 1 WHERE share_token = ?").bind(token),
      env.DB.prepare("DELETE FROM photos WHERE id >= ?").bind(photoId(403)),
    ]);
    const open = await album(token);
    expect(open).toContain("There are 3 photos you can see so far. The app makes the album once there are more.");
    expect(open).not.toMatch(/add (a few|photos)/i);
    await env.DB.prepare("UPDATE events SET reveal_mode = 'never' WHERE share_token = ?").bind(token).run();
    const hidden = await exports.default.fetch(`${ORIGIN}/e/${token}/album`);
    const text = await hidden.text();
    expect(text).toContain("The host is keeping these photos private.");
    expect(text).not.toMatch(/add (a few|photos)/i);
  });

  it("doesn't ask a guest to add photos to an event that has used the 10 it takes before it starts", async () => {
    const token = "b011".repeat(8);
    await makeEvent(token, "now", 500);
    await env.DB.prepare("DELETE FROM photos WHERE id >= ?").bind(photoId(503)).run();
    expect(await album(token)).toContain("Add a few more and the app makes the album for you.");
    await env.DB.prepare("UPDATE events SET event_date = date('now', '+5 days') WHERE share_token = ?").bind(token).run();
    expect(await album(token)).toContain("Add a few more and the app makes the album for you.");
    const waiting = env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) SELECT ?, event_id, 'Ann', 'image/jpeg', 1, 0 FROM photos WHERE id = ?");
    await env.DB.batch([503, 504, 505, 506, 507, 508, 509].map((number) => waiting.bind(photoId(number), photoId(500))));
    expect(await album(token)).not.toMatch(/add (a few|photos)/i);
  });
});

describe("the made album's pages", () => {
  const ORIGIN = "https://photos.example";
  const SECOND = 1000;

  type Shot = { guest: string; at: number; comments?: number; likes?: number };

  async function albumOf(shots: Shot[], { likes: likesOn = 1, comments: commentsOn = 1, cover = null }: { likes?: number; comments?: number; cover?: number | null } = {}): Promise<string> {
    const token = crypto.randomUUID().replaceAll("-", "");
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, likes_enabled, comments_enabled) VALUES ('host@example.com', 'Book', date('now'), ?, 0, 9999999999999, ?, ?) RETURNING id").bind(token, likesOn, commentsOn).first<{ id: number }>();
    for (const [i, { guest, at, comments = 0, likes = 0 }] of shots.entries()) {
      const id = crypto.randomUUID();
      if (i === cover) await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(id, event!.id).run();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, taken_at) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?)").bind(id, event!.id, guest, guest, i, START + at),
        ...Array.from({ length: comments }, () => env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Cy', 'Lovely', 1)").bind(id)),
        ...Array.from({ length: likes }, (_, n) => env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, 1)").bind(id, `liker-${n}`)),
      ]);
    }
    const page = await exports.default.fetch(`${ORIGIN}/e/${token}/album`, { headers: { cookie: "guest_name=Ann" } });
    expect(page.status).toBe(200);
    return page.text();
  }

  const spread = (count: number, gapMinutes: number, more: Partial<Shot> = {}): Shot[] => Array.from({ length: count }, (_, i) => ({ guest: i % 2 === 0 ? "Ann" : "Ben", at: i * gapMinutes * MINUTE, ...more }));

  it("name everyone who caught the same minute, and the one person behind a burst", async () => {
    const minute = ["Ann", "Ben", "Cat"].map((guest, i) => ({ guest, at: 60 * MINUTE + i * SECOND }));
    const photoBooth = Array.from({ length: 4 }, (_, i) => ({ guest: "Dee", at: 70 * MINUTE + i * 2 * SECOND }));
    const page = await albumOf([...spread(8, 7), ...minute, ...photoBooth]);
    expect(page).toContain("One minute, 3 cameras");
    expect(page).toContain("Dee, in quick succession");
  });

  it.each([
    [9, 5, "35 min"],
    [10, 15, "2 h"],
    [9, 10, "1 h 10 min"],
  ])("say how long a chapter lasted, without the photo on the cover: %i photos, %i minutes apart", async (count, gap, expected) => {
    expect(await albumOf(spread(count, gap))).toMatch(new RegExp(`photos · 2 people · ${expected}<`));
  });

  it.each([
    ["likes are off", { likes: 0 }, "The photos with the most comments"],
    ["comments are off", { comments: 0 }, "The photos with the most likes"],
    ["both are on", {}, "The photos with the most likes and comments"],
  ])("say why the favourites were picked when %s", async (_, switches, expected) => {
    expect(await albumOf(spread(30, 5, { likes: 1, comments: 1 }), switches)).toContain(`${expected}<`);
  });

  it("open on the photo the host chose as the cover, over one with more likes", async () => {
    const shots = [...spread(9, 5), { guest: "Eve", at: 60 * MINUTE }, { guest: "Dee", at: 65 * MINUTE, likes: 5 }];
    const coverBy = (html: string) => /<header class="cover">.*?aria-label="Photo by (\w+)"/s.exec(html)?.[1];
    expect(coverBy(await albumOf(shots))).toBe("Dee");
    expect(coverBy(await albumOf(shots, { cover: 9 }))).toBe("Eve");
  });

  it("are made from photos in the order they were taken, ignoring likes and comments the host has turned off", async () => {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('host@example.com', 'Order', date('now'), ?, 0) RETURNING id").bind(crypto.randomUUID().replaceAll("-", "")).first<{ id: number }>();
    for (const [id, uploadedAt, takenAt] of [["order-late", 1, 300], ["order-untimed", 200, null], ["order-early", 3, 100]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, taken_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)").bind(id, event!.id, uploadedAt, takenAt).run();
    }
    await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES ('order-early', 'Ben', 1)").run();
    await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES ('order-early', 'Ben', 'Lovely', 1)").run();
    const load = (likes: boolean, comments: boolean) => loadBookPhotos(env, event!.id, { guestId: null, seesEveryone: true }, { likes, comments });
    const photos = await load(true, true);
    expect(ids(photos)).toEqual(["order-early", "order-untimed", "order-late"]);
    expect(photos[0]).toMatchObject({ likes: 1, comments: 1 });
    expect((await load(false, true))[0]).toMatchObject({ likes: 0, comments: 1 });
    expect((await load(true, false))[0]).toMatchObject({ likes: 1, comments: 0 });
  });
});
