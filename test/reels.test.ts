import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB = "bbbbbbbb-2222-2222-2222-222222222222";

type Feed = { reels: { id: string; point: string; name: string; at: number; ms: number; likes: number; comments: number; liked: boolean; mine: boolean; pending: boolean; saveName: string; bytes: number | null }[]; before: number; total: number };

let token = "";
let eventId = 0;
const idOf = (number: number) => `${String(number).padStart(8, "0")}-0000-0000-0000-${String(eventId).padStart(12, "0")}`;
const numbersOf = (feed: Feed) => feed.reels.map((reel) => Number(reel.id.slice(0, 8)));

async function addEvent(plan = "guests_25") {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('reels@example.com', 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(token, Date.now(), plan)
    .first<{ id: number }>();
  eventId = row!.id;
}

// Clip 1 is the oldest. Every two share a time, so the row decides between them.
async function addClips(count: number, columns: Record<string, number | string> = {}) {
  for (let number = 1; number <= count; number++) {
    const row = { id: idOf(number), event_id: eventId, guest_name: "Ann", guest_id: ANN, content_type: "video/quicktime", created_at: 1000 + Math.floor(number / 2), duration_ms: 9000, original_bytes: 5000, ...columns };
    const names = Object.keys(row);
    await env.DB.prepare(`INSERT INTO photos (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
  }
}

const get = (path: string, guest = BOB) => exports.default.fetch(`https://example.com/e/${token}${path}`, { headers: { cookie: `guest_name=Vee; guest_id_${token}=${guest}` } });
async function feed(query: string, guest = BOB): Promise<Feed> {
  const response = await get(`/reels?${query}`, guest);
  expect(response.status).toBe(200);
  return response.json();
}
const countDown = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe("the feed of clips", () => {
  beforeEach(() => addEvent());

  it("opens around the tapped clip, newest first", async () => {
    await addClips(50);
    const page = await feed(`at=${idOf(30)}`);
    expect(numbersOf(page)).toEqual(countDown(40, 11));
    expect(page).toMatchObject({ before: 10, total: 50 });
  });

  it("pages both ways from its ends without a gap or a repeat", async () => {
    await addClips(50);
    const middle = await feed(`at=${idOf(30)}`);
    const older = await feed(`older=${middle.reels.at(-1)!.point}`);
    expect(numbersOf(older)).toEqual(countDown(10, 1));
    expect(older.before).toBe(40);
    const newer = await feed(`newer=${middle.reels[0]!.point}`);
    expect(numbersOf(newer)).toEqual(countDown(50, 41));
    expect(newer.before).toBe(0);
    expect(numbersOf(await feed(`older=${older.reels.at(-1)!.point}`))).toEqual([]);
  });

  it("starts at the newest when the tapped clip is gone", async () => {
    await addClips(3);
    expect(numbersOf(await feed("at=gone"))).toEqual([3, 2, 1]);
    expect(numbersOf(await feed(""))).toEqual([3, 2, 1]);
  });

  it("leaves photos out and answers with none when there are no clips", async () => {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 1)").bind(crypto.randomUUID(), eventId).run();
    expect(await feed("")).toEqual({ reels: [], before: 0, total: 0 });
  });

  it("says what the guest needs over the clip", async () => {
    await addClips(1, { taken_at: 500, width: 720, height: 1280 });
    await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, 'Vee', 1)").bind(idOf(1), BOB).run();
    await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Bob', 'Lovely', 1)").bind(idOf(1)).run();
    const forBob = (await feed("")).reels[0];
    expect(forBob).toMatchObject({ name: "Ann", at: 500, ms: 9000, width: 720, height: 1280, bytes: 5000, likes: 1, comments: 1, liked: true, mine: false, pending: false });
    expect(forBob!.saveName).toMatch(/\.mov$/);
    expect((await feed("", ANN)).reels[0]).toMatchObject({ liked: false, mine: true });
  });

  it("shows a waiting clip only to the guest who added it", async () => {
    await addClips(1, { approved: 0 });
    expect((await feed("")).reels).toEqual([]);
    expect((await feed("", ANN)).reels[0]).toMatchObject({ pending: true });
  });

  it.each(["older=x", "newer=1", "older=1,2,3", "older="])("refuses the place %s", async (query) => {
    expect((await get(`/reels?${query}`)).status).toBe(400);
  });

  it("is never kept by a shared cache", async () => {
    expect((await get("/reels")).headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("clips on the guest page", () => {
  it("shows a clip's length and says it is a video", async () => {
    await addEvent();
    await addClips(1);
    const html = await (await get("")).text();
    expect(html).toContain('data-clip="9000"');
    expect(html).toContain('alt="Video by Ann, 9 seconds"');
    expect(html).toContain('aria-label="Like video by Ann');
    expect(html).toMatch(/<span class="clip-mark" aria-hidden="true">.*?0:09/s);
    expect(html).toContain('data-clips="1"');
    expect(html).toContain("Download all photos and videos");
    expect(html).toContain("1 video, about 1 MB");
  });

  it("adds the reels view to a paid event, and to a free one only once it has a clip", async () => {
    await addEvent();
    expect(await (await get("")).text()).toContain('<dialog id="reels"');
    await addEvent("free");
    const free = await (await get("")).text();
    expect(free).not.toContain('id="reels"');
    expect(free).not.toContain("/assets/reels.");
    await addClips(1);
    expect(await (await get("")).text()).toContain('<dialog id="reels"');
  });

  it("leaves out likes and comments the host switched off", async () => {
    await addEvent();
    await env.DB.prepare("UPDATE events SET likes_enabled = 0, comments_enabled = 0 WHERE id = ?").bind(eventId).run();
    const html = await (await get("")).text();
    expect(html).toContain('<dialog id="reels"');
    expect(html).not.toContain('id="reels-like"');
    expect(html).not.toContain('id="reels-comments-sheet"');
  });

  it("tells the slideshow and the new photos check which ones are clips", async () => {
    await addEvent();
    await addClips(1);
    const { photos } = (await (await get("/slideshow/photos")).json()) as { photos: { ms?: number }[] };
    expect(photos[0]!.ms).toBe(9000);
  });
});
