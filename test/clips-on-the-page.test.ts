import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB = "bbbbbbbb-2222-2222-2222-222222222222";

let token = "";
let eventId = 0;
const idOf = (number: number) => `${String(number).padStart(8, "0")}-0000-0000-0000-${String(eventId).padStart(12, "0")}`;

async function addEvent(plan = "guests_25") {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('clips@example.com', 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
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

const tileIn = (html: string) => html.slice(html.indexOf("<figure"), html.indexOf("</figure>"));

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

  it("tells the viewer all it needs to show and save a clip", async () => {
    await addEvent();
    await addClips(1, { taken_at: 500, width: 720, height: 1280 });
    await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, 'Vee', 1)").bind(idOf(1), BOB).run();
    await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Bob', 'Lovely', 1)").bind(idOf(1)).run();
    const forBob = tileIn(await (await get("")).text());
    for (const attribute of ['data-comments="1"', 'data-name="Ann"', 'data-taken="500"', 'data-w="720"', 'data-h="1280"', 'data-clip="9000"', 'data-bytes="5000"']) expect(forBob).toContain(attribute);
    expect(forBob).toMatch(/data-save-name="[^"]+\.mov"/);
    expect(forBob).toMatch(/class="like" aria-pressed="true"/);
    expect(forBob).not.toContain("data-mine");
    const forAnn = tileIn(await (await get("", ANN)).text());
    expect(forAnn).toContain('data-mine="1"');
    expect(forAnn).toMatch(/class="like" aria-pressed="false"/);
  });

  it("sends a photo's size to nobody, since only a video's decides how it is saved", async () => {
    await addEvent();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, original_bytes, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 5000, 1)").bind(crypto.randomUUID(), eventId).run();
    expect(tileIn(await (await get("")).text())).not.toContain("data-bytes");
  });

  it("shows a waiting clip only to the guest who added it", async () => {
    await addEvent();
    await addClips(1, { approved: 0 });
    expect(await (await get("")).text()).not.toContain(idOf(1));
    expect(tileIn(await (await get("", ANN)).text())).toContain('data-pending="1"');
  });

  it.each(["guests_25", "free"])("has one viewer for photos and videos on a %s event, with playback hidden until a video shows", async (plan) => {
    await addEvent(plan);
    const html = await (await get("")).text();
    expect(html.match(/<dialog id="viewer"/g)).toHaveLength(1);
    expect(html).toContain('<div id="video-controls" hidden>');
    expect(html).not.toContain('id="reels"');
  });

  it("leaves out likes and comments the host switched off", async () => {
    await addEvent();
    await addClips(1);
    await env.DB.prepare("UPDATE events SET likes_enabled = 0, comments_enabled = 0 WHERE id = ?").bind(eventId).run();
    const html = await (await get("")).text();
    expect(html).toContain('id="video-play"');
    for (const id of ["like-full", "liked-by", "comments-btn", "comments-panel"]) expect(html).not.toContain(`id="${id}"`);
  });

  it("tells the slideshow and the new photos check which ones are clips", async () => {
    await addEvent();
    await addClips(1);
    const { photos } = (await (await get("/slideshow/photos")).json()) as { photos: { ms?: number }[] };
    expect(photos[0]!.ms).toBe(9000);
  });
});

describe("a host's actions on a clip", () => {
  const HOST = "c1".repeat(32);
  const OTHER_HOST = "c2".repeat(32);

  async function signIn(session: string, email: string) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
    const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT OR REPLACE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  }

  const act = (path: string, cookie: string, body?: string) =>
    exports.default.fetch(`https://example.com/e/${token}/photos/${idOf(1)}/${path}`, { method: "POST", headers: { cookie, "content-type": "application/json", origin: "https://example.com" }, body: body ?? null });
  const stored = () => env.DB.prepare("SELECT album_id, starred_at, (SELECT COUNT(*) FROM photo_reports WHERE photo_id = photos.id) AS reports FROM photos WHERE id = ?").bind(idOf(1)).first<{ album_id: number | null; starred_at: number | null; reports: number }>();

  async function clipInAlbumEvent(): Promise<number> {
    await addEvent();
    await addClips(1);
    await signIn(HOST, "clips@example.com");
    await signIn(OTHER_HOST, "other@example.com");
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Party', 1) RETURNING id").bind(eventId).first<{ id: number }>();
    return album!.id;
  }

  it("lets the host highlight it and put it in an album", async () => {
    const album = await clipInAlbumEvent();
    expect((await act("star", `session=${HOST}`)).status).toBe(200);
    expect((await act("album", `session=${HOST}`, JSON.stringify({ album }))).status).toBe(200);
    expect(await stored()).toMatchObject({ album_id: album });
    expect((await stored())!.starred_at).toBeTypeOf("number");
  });

  it.each([
    ["a guest", () => `guest_name=Vee; guest_id_${token}=${BOB}`],
    ["another host", () => `session=${OTHER_HOST}`],
  ])("refuses %s", async (_who, cookie) => {
    const album = await clipInAlbumEvent();
    expect((await act("star", cookie())).status).toBe(403);
    expect((await act("album", cookie(), JSON.stringify({ album }))).status).toBe(403);
    expect(await stored()).toMatchObject({ album_id: null, starred_at: null });
  });

  it("takes a guest's report of it, but not one from someone who gave no name", async () => {
    await clipInAlbumEvent();
    expect((await act("report", "")).status).toBe(403);
    expect((await stored())!.reports).toBe(0);
    expect((await act("report", `guest_name=Vee; guest_id_${token}=${BOB}`)).status).toBe(204);
    expect((await stored())!.reports).toBe(1);
  });
});
