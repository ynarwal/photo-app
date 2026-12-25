import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import worker from "../src/index";
import { photoFiles } from "../src/features/photo-files";
import { addPendingClip } from "../src/features/photo-files/clips/queries";
import { signedGuestCookie } from "./guest-cookie";

const PART_BYTES = 8 * 1024 * 1024;
const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB = "bbbbbbbb-2222-2222-2222-222222222222";
const HOUR_MS = 60 * 60 * 1000;

let token = "";
let eventId = 0;
let signedIds: Record<string, string> = {};
const guest = (name: string, id: string) => `guest_name=${name}; ${signedIds[id]}`;
const jpeg = (name: string) => new File([imageBytes("image/jpeg", [1])], name, { type: "image/jpeg" });

function bytes(length: number, seed = 1): Uint8Array<ArrayBuffer> {
  return new Uint8Array(length).map((_, i) => (i * 31 + seed) % 251);
}

async function addEvent(settings: Record<string, number | string> = {}) {
  token = crypto.randomUUID().replaceAll("-", "");
  const columns = { host_email: "clips@example.com", name: "Party", event_date: "2026-06-01", share_token: token, created_at: Date.now(), plan: "guests_25", ...settings };
  const names = Object.keys(columns);
  const row = await env.DB.prepare(`INSERT INTO events (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")}) RETURNING id`).bind(...Object.values(columns)).first<{ id: number }>();
  eventId = row!.id;
  signedIds = { [ANN]: await signedGuestCookie(token, ANN), [BOB]: await signedGuestCookie(token, BOB) };
}

async function call(method: string, path: string, cookie: string, body: BodyInit | null = null, headers: Record<string, string> = {}, withEnv: Env = env) {
  const ctx = createExecutionContext();
  const sized = body instanceof Uint8Array ? { "content-length": String(body.length) } : {};
  const response = await worker.fetch(new Request(`https://example.com/e/${token}${path}`, { method, headers: { cookie, ...sized, ...headers }, body }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function details(original: number, clip: number, changes: Record<string, string | File> = {}) {
  const form = new FormData();
  const fields = { type: "video/quicktime", original_bytes: String(original), clip_bytes: String(clip), duration_ms: "12000", width: "1080", height: "1920", album: "", thumb: jpeg("thumb.jpg"), display: jpeg("display.jpg"), ...changes };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

async function start(cookie: string, original: number, clip: number, changes: Record<string, string | File> = {}) {
  const response = await call("POST", "/clips", cookie, details(original, clip, changes));
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function sendParts(cookie: string, id: string, file: "original" | "clip", data: Uint8Array) {
  const etags: string[] = [];
  for (let at = 0; at < data.length; at += PART_BYTES) {
    const response = await call("PUT", `/clips/${id}/${file}/${etags.length + 1}`, cookie, data.slice(at, at + PART_BYTES));
    expect(response.status).toBe(200);
    etags.push(((await response.json()) as { etag: string }).etag);
  }
  return etags;
}

async function addClip(cookie: string, original: Uint8Array, clip: Uint8Array) {
  const id = await start(cookie, original.length, clip.length);
  const etags = JSON.stringify({ original: await sendParts(cookie, id, "original", original), clip: await sendParts(cookie, id, "clip", clip) });
  const response = await call("POST", `/clips/${id}`, cookie, etags);
  return { id, etags, response };
}

async function fillEvent(photos: number) {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'fill-' || ?1 || '-' || i, ?1, 'Old', 'image/jpeg', 1 FROM n`,
  ).bind(eventId, photos).run();
}

describe("video clips", () => {
  beforeEach(() => addEvent());

  it("stores a clip sent in parts and plays the compressed copy", async () => {
    const original = bytes(PART_BYTES + 1000);
    const clip = bytes(5000, 7);
    const { id, response } = await addClip(guest("Ann", ANN), original, clip);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id, pending: false, saveName: expect.stringMatching(/\.mov$/) });

    const played = await call("GET", `/photos/${id}/clip`, guest("Bob", BOB));
    expect(played.status).toBe(200);
    expect(played.headers.get("content-type")).toBe("video/mp4");
    expect(new Uint8Array(await played.arrayBuffer())).toEqual(clip);

    const saved = await call("GET", `/photos/${id}/original`, guest("Bob", BOB));
    expect((await saved.arrayBuffer()).byteLength).toBe(original.length);
    const row = await env.DB.prepare("SELECT duration_ms, original_bytes FROM photos WHERE id = ?").bind(id).first();
    expect(row).toEqual({ duration_ms: 12000, original_bytes: original.length });
  });

  it.each([
    ["bytes=0-1", "bytes 0-1/5000", 0, 2],
    ["bytes=4000-", "bytes 4000-4999/5000", 4000, 5000],
    ["bytes=4990-9999", "bytes 4990-4999/5000", 4990, 5000],
    ["bytes=-10", "bytes 4990-4999/5000", 4990, 5000],
  ])("answers the player's range %s", async (range, contentRange, from, to) => {
    const clip = bytes(5000, 7);
    const { id } = await addClip(guest("Ann", ANN), bytes(100), clip);
    const response = await call("GET", `/photos/${id}/clip`, guest("Bob", BOB), null, { range });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe(contentRange);
    expect(response.headers.get("content-length")).toBe(String(to - from));
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(clip.slice(from, to));
  });

  it("refuses a range past the end of the clip", async () => {
    const { id } = await addClip(guest("Ann", ANN), bytes(100), bytes(5000));
    const response = await call("GET", `/photos/${id}/clip`, guest("Bob", BOB), null, { range: "bytes=5000-" });
    expect(response.status).toBe(416);
    expect(response.headers.get("content-range")).toBe("bytes */5000");
  });

  it("plays the original when the phone couldn't compress it", async () => {
    const original = bytes(3000);
    const { id, response } = await addClip(guest("Ann", ANN), original, new Uint8Array());
    expect(response.status).toBe(201);
    const played = await call("GET", `/photos/${id}/clip`, guest("Bob", BOB));
    expect(played.headers.get("content-type")).toBe("video/mp4");
    expect(new Uint8Array(await played.arrayBuffer())).toEqual(original);
  });

  it("gives the same answer when the finish is sent again", async () => {
    const cookie = guest("Ann", ANN);
    const { id, etags } = await addClip(cookie, bytes(100), bytes(50));
    const again = await call("POST", `/clips/${id}`, cookie, etags);
    expect(again.status).toBe(201);
    expect(await again.json()).toMatchObject({ id, pending: false });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(1);
  });

  it("stores the same clip once", async () => {
    const first = await addClip(guest("Ann", ANN), bytes(100), bytes(50));
    const second = await addClip(guest("Bob", BOB), bytes(100), bytes(50));
    expect(await second.response.json()).toMatchObject({ id: first.id });
  });

  it("only lets the guest who started a clip send and finish it", async () => {
    const id = await start(guest("Ann", ANN), 100, 0);
    expect((await call("PUT", `/clips/${id}/original/1`, guest("Bob", BOB), bytes(100))).status).toBe(404);
    expect((await call("POST", `/clips/${id}`, guest("Bob", BOB), "{}")).status).toBe(404);
  });

  it("refuses parts it didn't ask for", async () => {
    const cookie = guest("Ann", ANN);
    const id = await start(cookie, 100, 0);
    expect((await call("PUT", `/clips/${id}/original/1`, cookie, bytes(99))).status).toBe(400);
    expect((await call("PUT", `/clips/${id}/original/2`, cookie, bytes(100))).status).toBe(404);
    expect((await call("PUT", `/clips/${id}/clip/1`, cookie, bytes(100))).status).toBe(404);
    expect((await call("POST", `/clips/${id}`, cookie, JSON.stringify({ original: [], clip: [] }))).status).toBe(400);
  });

  it.each<[string, Record<string, string>, number]>([
    ["longer than 30 seconds", { duration_ms: "30501" }, 413],
    ["with no length", { duration_ms: "" }, 400],
    ["over 100 MB", { original_bytes: String(100 * 1024 * 1024 + 1) }, 413],
    ["of another type", { type: "text/html" }, 415],
  ])("refuses a clip %s", async (_name, changes, status) => {
    expect((await call("POST", "/clips", guest("Ann", ANN), details(100, 0, changes))).status).toBe(status);
  });

  it("takes a 30 second clip that ran a few frames over", async () => {
    await start(guest("Ann", ANN), 100, 0, { duration_ms: "30033" });
  });

  it("holds a clip for the host's approval", async () => {
    await addEvent({ approval_required: 1 });
    const { id, response } = await addClip(guest("Ann", ANN), bytes(100), bytes(50));
    expect(await response.json()).toMatchObject({ pending: true });
    expect((await call("GET", `/photos/${id}/clip`, guest("Bob", BOB))).status).toBe(404);
    expect((await call("GET", `/photos/${id}/clip`, guest("Ann", ANN))).status).toBe(200);
  });

  it("takes no clips on a free event", async () => {
    await addEvent({ plan: "free" });
    expect((await call("POST", "/clips", guest("Ann", ANN), details(100, 0))).status).toBe(403);
  });

  it("counts a clip as ten photos towards the event's limit", async () => {
    await fillEvent(2490);
    const { response } = await addClip(guest("Ann", ANN), bytes(100), bytes(50));
    expect(response.status).toBe(201);
    const photo = new FormData();
    photo.append("original", new File([imageOfSize("image/png", 9)], "a.png", { type: "image/png" }));
    photo.append("thumb", jpeg("thumb.jpg"));
    expect((await call("POST", "/photos", guest("Bob", BOB), photo)).status).toBe(403);
  });

  it("turns a clip away when fewer than ten photos' room is left", async () => {
    await fillEvent(2491);
    const response = await call("POST", "/clips", guest("Ann", ANN), details(100, 0));
    expect(response.status).toBe(403);
    expect(await response.text()).toContain("no room for another video");
  });

  it("keeps nothing of a clip that found the last room taken", async () => {
    const id = crypto.randomUUID();
    const clip = { id, event_id: eventId, guest_id: ANN, content_type: "video/mp4", album_id: null, width: 1, height: 1, taken_at: null, latitude: null, longitude: null, duration_ms: 1000, sizes: { original: 100, clip: 50 } };
    const still = { thumb: jpeg("thumb.jpg"), display: jpeg("display.jpg") };
    expect(await addPendingClip(env, clip, still, { limit: 9, since: 0 })).toBe(false);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM pending_uploads WHERE id = ?").bind(id).first("n")).toBe(0);
    expect((await env.PHOTOS.list({ prefix: `events/${eventId}/${id}/` })).objects).toEqual([]);
  });

  it("checks a clip's still picture when the host turned the photo check on", async () => {
    await addEvent({ flag_photos: 1 });
    const cookie = guest("Ann", ANN);
    const id = await start(cookie, 100, 0);
    const original = await sendParts(cookie, id, "original", bytes(100));
    const seen: unknown[] = [];
    const ai = { run: async (_model: string, input: unknown) => { seen.push(input); return { response: "none" }; } } as unknown as Ai;
    const response = await call("POST", `/clips/${id}`, cookie, JSON.stringify({ original, clip: [] }), {}, { ...env, AI: ai });
    expect(response.status).toBe(201);
    expect(JSON.stringify(seen)).toContain(btoa(String.fromCharCode(255, 216, 255, 1)));
    expect(seen).toMatchObject([{ images: [{ content_type: "image/jpeg" }] }]);
  });

  it("counts a clip as ten photos towards the guest's hourly limit", async () => {
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 491)
        INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) SELECT 'hour-' || ?1 || '-' || i, ?1, 'Ann', 'image/jpeg', ?2, ?3 FROM n`,
    ).bind(eventId, Date.now(), ANN).run();
    const response = await call("POST", "/clips", guest("Ann", ANN), details(100, 0));
    expect(response.status).toBe(429);
    expect(await response.text()).toContain("no room for another video yet");
  });

  it("removes every file of a clip the guest deletes", async () => {
    const cookie = guest("Ann", ANN);
    const { id } = await addClip(cookie, bytes(100), bytes(50));
    const response = await call("POST", `/photos/${id}/delete`, cookie, new FormData());
    expect(response.status).toBeLessThan(400);
    expect((await env.PHOTOS.list({ prefix: `events/${eventId}/${id}/` })).objects).toEqual([]);
  });

  it("clears a clip that never finished", async () => {
    const cookie = guest("Ann", ANN);
    const id = await start(cookie, 100, 0);
    const [etag] = await sendParts(cookie, id, "original", bytes(100));
    const uploadId = await env.DB.prepare("SELECT original_upload_id FROM pending_uploads WHERE id = ?").bind(id).first<string>("original_upload_id");
    await env.DB.prepare("UPDATE pending_uploads SET created_at = ? WHERE id = ?").bind(Date.now() - 25 * HOUR_MS, id).run();
    await photoFiles.scheduled!(env);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM pending_uploads WHERE id = ?").bind(id).first("n")).toBe(0);
    expect((await env.PHOTOS.list({ prefix: `events/${eventId}/${id}/` })).objects).toEqual([]);
    const upload = env.PHOTOS.resumeMultipartUpload(`events/${eventId}/${id}/original`, uploadId!);
    await expect(upload.complete([{ partNumber: 1, etag: etag! }])).rejects.toThrow();
  });
});

describe("a host starting a clip with no guest id", () => {
  it("is given a signed one for the event", async () => {
    const session = crypto.randomUUID();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session))), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, "clips@example.com", Date.now() + 3600_000).run();
    const response = await call("POST", "/clips", `session=${session}`, details(100, 0));
    expect(response.status).toBe(201);
    const cookie = response.headers.getSetCookie().find((set) => set.startsWith(`guest_id_${token}=`))?.split(";")[0] ?? "";
    const id = cookie.split("=")[1]?.split(".")[0] ?? "";
    expect(cookie).toBe(await signedGuestCookie(token, id));
  });
});
