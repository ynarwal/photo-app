import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { chaptersOf, type BookPhoto } from "../src/features/photo-book/chapters";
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
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, reveal_mode) VALUES ('host@example.com', 'Book <party>', '2027-01-16', ?, 0, 9999999999999, ?) RETURNING id")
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
});
