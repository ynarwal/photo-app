import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { addPendingClip, type NewClip } from "../src/features/photo-files/clips/queries";
import { clearPendingUploads } from "../src/features/photo-files/pending/queries";
import { photoKeys, recordPendingUpload, type NewPhoto } from "../src/features/photo-files/queries";
import { FOUND_MAX } from "../src/features/photo-files/routes";
import { sha256Hex } from "../src/features/photo-files/upload";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes } from "./fake-images";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "gaps@example.com";
const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const HOUR_MS = 60 * 60 * 1000;
const FREE_LIMIT = 2_000;
const FLAGS_ON: Env = {
  ...env,
  FEATURE_FLAG_PRESIGNED_URLS: "on",
  FEATURE_FLAG_PHOTO_LOCATION: "on",
  R2_BUCKET_URL: "https://account.r2.example/bucket",
  R2_ACCESS_KEY_ID: "key-id",
  R2_SECRET_ACCESS_KEY: "secret",
};
const ORIGINAL = imageBytes("image/png", [1, 2, 3, 4]);
const THUMB = imageBytes("image/jpeg", [5]);
const DISPLAY = imageBytes("image/jpeg", [6, 7]);
const COPY = new Uint8Array([8, 9, 10]);
const FILE_KINDS = ["original", "thumb", "display"] as const;

let token = "";
let eventId = 0;

let annIdCookie = "";
const guest = () => `guest_name=Ann; ${annIdCookie}`;
const jpeg = (bytes: Uint8Array<ArrayBuffer>) => new File([bytes], "a.jpg", { type: "image/jpeg" });

async function addEvent(settings: Record<string, number | string> = {}) {
  token = crypto.randomUUID().replaceAll("-", "");
  annIdCookie = await signedGuestCookie(token, ANN);
  const columns = { host_email: HOST_EMAIL, name: "Party", event_date: "2026-06-01", share_token: token, created_at: Date.now(), plan: "guests_25", ...settings };
  const names = Object.keys(columns);
  const row = await env.DB.prepare(`INSERT INTO events (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")}) RETURNING id`).bind(...Object.values(columns)).first<{ id: number }>();
  eventId = row!.id;
}

async function fillEvent(photos: number) {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'fill-' || ?1 || '-' || i, ?1, 'Old', 'image/jpeg', 1 FROM n`,
  ).bind(eventId, photos).run();
}

async function send(path: string, init: { method: string; headers?: Record<string, string>; body?: BodyInit | null }, withEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, init), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function call(method: string, path: string, { cookie = guest(), body = null, headers = {}, withEnv = env }: { cookie?: string; body?: BodyInit | null; headers?: Record<string, string>; withEnv?: Env } = {}) {
  const sized = body instanceof Uint8Array ? { "content-length": String(body.length) } : {};
  return send(`/e/${token}${path}`, { method, headers: { cookie, ...sized, ...headers }, body }, withEnv);
}

function formOf(fields: Record<string, string | File>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

function photoForm() {
  return formOf({ original: new File([ORIGINAL], "a.png", { type: "image/png" }), thumb: jpeg(THUMB), display: jpeg(DISPLAY) });
}

async function uploadPhoto(withEnv: Env = env) {
  return call("POST", "/photos", { body: photoForm(), withEnv });
}

async function addPhoto() {
  const response = await uploadPhoto();
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

function clipForm(changes: Record<string, string> = {}) {
  const fields = { type: "video/webm", original_bytes: String(ORIGINAL.length), clip_bytes: String(COPY.length), duration_ms: "12000", album: "", thumb: jpeg(THUMB), display: jpeg(DISPLAY) };
  return formOf({ ...fields, ...changes });
}

async function startClip(changes: Record<string, string> = {}, withEnv: Env = env) {
  const response = await call("POST", "/clips", { body: clipForm(changes), withEnv });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function sendPart(id: string, file: "original" | "clip", data: Uint8Array<ArrayBuffer>) {
  const response = await call("PUT", `/clips/${id}/${file}/1`, { body: data });
  expect(response.status).toBe(200);
  return ((await response.json()) as { etag: string }).etag;
}

async function addClip(changes: Record<string, string> = {}, withEnv: Env = env) {
  const id = await startClip(changes, withEnv);
  const body = JSON.stringify({ original: [await sendPart(id, "original", ORIGINAL)], clip: [await sendPart(id, "clip", COPY)] });
  const finish = () => call("POST", `/clips/${id}`, { body, withEnv });
  const response = await finish();
  expect(response.status).toBe(201);
  return { id, response, finish };
}

async function addAlbum() {
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Dancing', 1) RETURNING id").bind(eventId).first<{ id: number }>();
  return row!.id;
}

async function contentType(id: string, kind: keyof ReturnType<typeof photoKeys>) {
  return (await env.PHOTOS.head(photoKeys(eventId, id)[kind]))?.httpMetadata?.contentType;
}

const countRows = (table: "photos" | "pending_uploads") => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first("n");

async function storedFiles() {
  const stored = await env.PHOTOS.list({ prefix: `events/${eventId}/` });
  return stored.objects.map(({ key }) => key.split("/").pop() ?? "").sort();
}

function wrap<T extends object>(target: T, overrides: Partial<T>): T {
  return new Proxy(target, {
    get(object, property) {
      const value = Reflect.get(property in overrides ? overrides : object, property);
      return typeof value === "function" && !(property in overrides) ? value.bind(object) : value;
    },
  });
}

const withPhotos = (overrides: Partial<R2Bucket>, base: Env = env): Env => Object.create(base, { PHOTOS: { value: wrap(env.PHOTOS, overrides) } });

type Batch = D1Database["batch"];

function withPhotoInsert(insert: (save: () => ReturnType<Batch>) => ReturnType<Batch>): Env {
  let isInserting = false;
  const db = wrap(env.DB, {
    prepare: (sql) => {
      isInserting = sql.includes("INSERT OR IGNORE INTO photos ") || (isInserting && sql.includes("INTO photo_uploaders"));
      return env.DB.prepare(sql);
    },
    batch: <T>(statements: D1PreparedStatement[]) => {
      const run = () => env.DB.batch<T>(statements);
      if (!isInserting) return run();
      isInserting = false;
      return insert(run) as Promise<D1Result<T>[]>;
    },
  });
  return Object.create(env, { DB: { value: db } });
}

async function startDirect() {
  const fields = { type: "image/png", original_bytes: String(ORIGINAL.length), thumb_bytes: String(THUMB.length), display_bytes: String(DISPLAY.length) };
  const response = await call("POST", "/photos/direct", { body: formOf(fields), withEnv: FLAGS_ON });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function arrive(id: string, kinds: readonly (typeof FILE_KINDS)[number][] = FILE_KINDS) {
  const bytes = { original: ORIGINAL, thumb: THUMB, display: DISPLAY };
  for (const kind of kinds) await env.PHOTOS.put(photoKeys(eventId, id)[kind], bytes[kind]);
}

const finishDirect = (id: string, withEnv = FLAGS_ON) => call("POST", `/photos/direct/${id}`, { withEnv });

beforeEach(() => addEvent());
afterEach(() => vi.restoreAllMocks());

describe("what each stored file is labelled as", () => {
  it("labels a photo's original as itself and its smaller copies as JPEG", async () => {
    const id = await addPhoto();
    expect(await contentType(id, "original")).toBe("image/png");
    expect(await contentType(id, "thumb")).toBe("image/jpeg");
    expect(await contentType(id, "display")).toBe("image/jpeg");
  });

  it("labels a clip's original, compressed copy and still pictures", async () => {
    const { id } = await addClip();
    expect(await contentType(id, "original")).toBe("video/webm");
    expect(await contentType(id, "clip")).toBe("video/mp4");
    expect(await contentType(id, "thumb")).toBe("image/jpeg");
    expect(await contentType(id, "display")).toBe("image/jpeg");
  });
});

describe("a clip's details", () => {
  it("reach the photo row", async () => {
    await addEvent({ photo_map: 1 });
    const albumId = await addAlbum();
    const takenAt = Date.UTC(2026, 5, 1, 18);
    const details = { album: String(albumId), width: "1080", height: "1920", taken_at: String(takenAt), latitude: "-33.856800", longitude: "151.215300" };
    const { id } = await addClip(details, FLAGS_ON);
    const row = await env.DB.prepare("SELECT album_id, width, height, taken_at, latitude, longitude FROM photos WHERE id = ?").bind(id).first();
    expect(row).toEqual({ album_id: albumId, width: 1080, height: 1920, taken_at: takenAt, latitude: -33.8568, longitude: 151.2153 });
  });

  it("gets the same answer twice for a clip waiting for approval in an album", async () => {
    await addEvent({ approval_required: 1 });
    const albumId = await addAlbum();
    const { response, finish } = await addClip({ album: String(albumId) });
    const first = await response.json();
    expect(first).toMatchObject({ pending: true, album: String(albumId) });
    const again = await finish();
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(first);
  });

  it("gets no album in either answer when it has none", async () => {
    const { response, finish } = await addClip();
    const first = await response.json();
    expect(await (await finish()).json()).toEqual(first);
    expect(first).not.toHaveProperty("album");
  });
});

describe("a clip without a compressed copy", () => {
  it("opens no upload for one", async () => {
    const id = await startClip({ clip_bytes: "0" });
    expect(await env.DB.prepare("SELECT clip_upload_id FROM pending_uploads WHERE id = ?").bind(id).first("clip_upload_id")).toBeNull();
  });
});

describe("a clip that loses the last room while starting", () => {
  it.each([
    ["with a compressed copy", COPY.length, 2],
    ["without a compressed copy", 0, 1],
  ])("is turned away and its uploads are thrown away, %s", async (_, copyBytes, uploads) => {
    await fillEvent(2_500);
    const opened: R2MultipartUpload[] = [];
    const aborted: string[] = [];
    const watched = withPhotos({
      createMultipartUpload: async (key, options) => {
        const upload = await env.PHOTOS.createMultipartUpload(key, options);
        opened.push(upload);
        return wrap(upload, { abort: () => (aborted.push(key), upload.abort()) });
      },
    });
    const clip: NewClip = {
      id: crypto.randomUUID(),
      event_id: eventId,
      guest_id: ANN,
      content_type: "video/webm",
      album_id: null,
      width: null,
      height: null,
      taken_at: null,
      latitude: null,
      longitude: null,
      duration_ms: 1000,
      sizes: { original: ORIGINAL.length, clip: copyBytes },
    };
    const added = await addPendingClip(watched, clip, { thumb: jpeg(THUMB), display: jpeg(DISPLAY) }, { limit: 2_500, since: 0 });
    expect(added).toBe(false);
    expect(opened).toHaveLength(uploads);
    expect(aborted).toEqual(opened.map(({ key }) => key));
    expect(await countRows("pending_uploads")).toBe(0);
  });
});

describe("a clip whose files are gone", () => {
  it("is not found when the player asks for a later part", async () => {
    const { id } = await addClip();
    await env.PHOTOS.delete(Object.values(photoKeys(eventId, id)));
    expect((await call("GET", `/photos/${id}/clip`, { headers: { range: "bytes=2-" } })).status).toBe(404);
  });
});

describe("a free event", () => {
  it("says why a video can't be added", async () => {
    await addEvent({ plan: "free" });
    const response = await call("POST", "/clips", { body: clipForm() });
    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Videos can’t be added to this event, only photos.");
  });
});

describe("a photo whose save lost its answer", () => {
  it.each([
    ["an error", new Error("Network connection lost."), "Network connection lost."],
    ["something that isn't an error", "gone", "unknown error"],
  ])("is kept, and the log says so after %s", async (_, thrown, reason) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const answerLost = withPhotoInsert(async (save) => {
      await save();
      throw thrown;
    });
    expect((await uploadPhoto(answerLost)).status).toBe(201);
    expect(warn).toHaveBeenCalledWith(`saved a photo, but lost the database's answer: ${reason}`);
    expect(await countRows("photos")).toBe(1);
    expect(await storedFiles()).toEqual(["display", "original", "thumb"]);
  });
});

describe("a photo that loses to a copy which is then deleted", () => {
  it("fails without calling an unlimited event full, and leaves no files", async () => {
    await addEvent({ plan: "before_pricing" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const hash = await sha256Hex(new Blob([ORIGINAL]).stream());
    const rivalRemoved = withPhotoInsert(async (save) => {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, content_hash) VALUES ('rival', ?, 'Bo', 'image/png', 1, ?)").bind(eventId, hash).run();
      const result = await save();
      await env.DB.prepare("DELETE FROM photos WHERE id = 'rival'").run();
      return result;
    });
    expect((await uploadPhoto(rivalRemoved)).status).toBe(500);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("lost the race to a photo that is already gone"));
    expect(await storedFiles()).toEqual([]);
  });
});

describe("a direct upload", () => {
  it.each(FILE_KINDS)("is not recorded while its %s is missing", async (missing) => {
    const id = await startDirect();
    await arrive(id, FILE_KINDS.filter((kind) => kind !== missing));
    const response = await finishDirect(id);
    expect(response.status).toBe(409);
    expect(await response.text()).toBe("The photo didn’t arrive.");
    expect(await countRows("photos")).toBe(0);
    expect(await countRows("pending_uploads")).toBe(1);
  });

  it("keeps the room it held when the event fills up before it finishes", async () => {
    await addEvent({ plan: "free" });
    await fillEvent(FREE_LIMIT - 1);
    const id = await startDirect();
    await arrive(id);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('last', ?, 'Bo', 'image/png', 1)").bind(eventId).run();
    expect((await finishDirect(id)).status).toBe(201);
  });

  it("can be finished again after its thumbnail couldn't be read for the photo check", async () => {
    await addEvent({ flag_photos: 1 });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await startDirect();
    await arrive(id);
    const thumbKey = photoKeys(eventId, id).thumb;
    const isWholeThumb = (key: string, options?: R2GetOptions) => key === thumbKey && !options?.range;
    const unreadable = withPhotos({ get: ((key: string, options?: R2GetOptions) => (isWholeThumb(key, options) ? Promise.resolve(null) : env.PHOTOS.get(key, options))) as R2Bucket["get"] }, FLAGS_ON);
    expect((await finishDirect(id, unreadable)).status).toBe(500);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("the uploaded thumbnail is gone"));
    expect(await countRows("pending_uploads")).toBe(1);
  });

  it("says it was already finished when another request recorded it first, and keeps the files", async () => {
    const id = crypto.randomUUID();
    await arrive(id);
    const photo: NewPhoto = {
      id,
      eventId,
      guestName: "Ann",
      guestId: ANN,
      contentType: "image/png",
      originalBytes: ORIGINAL.length,
      albumId: null,
      pending: false,
      held: Promise.resolve(false),
      flag: Promise.resolve(null),
      contentHash: null,
      width: null,
      height: null,
      takenAt: null,
      coordinates: null,
      durationMs: null,
    };
    await expect(recordPendingUpload(env, photo, { limit: null, since: 0 })).rejects.toThrow("this upload was already finished");
    expect(await storedFiles()).toEqual(["display", "original", "thumb"]);
  });
});

describe("clearing uploads that never finished", () => {
  const clearAll = (withEnv: Env = env) => clearPendingUploads(withEnv, Date.now() + HOUR_MS);

  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM pending_uploads").run();
  });

  it("throws away the parts of both a clip and its compressed copy", async () => {
    const id = await startClip();
    const row = await env.DB.prepare("SELECT original_upload_id, clip_upload_id FROM pending_uploads WHERE id = ?").bind(id).first<{ original_upload_id: string; clip_upload_id: string }>();
    await clearAll();
    const keys = photoKeys(eventId, id);
    await expect(env.PHOTOS.resumeMultipartUpload(keys.original, row!.original_upload_id).uploadPart(1, ORIGINAL)).rejects.toThrow();
    await expect(env.PHOTOS.resumeMultipartUpload(keys.clip, row!.clip_upload_id).uploadPart(1, COPY)).rejects.toThrow();
  });

  it("has no parts to throw away for a photo", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await startDirect();
    await clearAll();
    expect(warn).not.toHaveBeenCalled();
    expect(await countRows("pending_uploads")).toBe(0);
  });

  it("logs the file whose parts it couldn't throw away, and still clears the upload", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = await startClip({ clip_bytes: "0" });
    const refusing = withPhotos({
      resumeMultipartUpload: (key, uploadId) => wrap(env.PHOTOS.resumeMultipartUpload(key, uploadId), { abort: () => Promise.reject(new Error("no such upload")) }),
    });
    await clearAll(refusing);
    expect(warn).toHaveBeenCalledWith(`could not abandon the parts of ${photoKeys(eventId, id).original}: Error: no such upload`);
    expect(await countRows("pending_uploads")).toBe(0);
  });
});

describe("asking for a zip of found photos", () => {
  const ids = (count: number) => formOf({ ids: Array.from({ length: count }, (_, i) => i.toString(36)).join(",") });
  const refusal = `Choose between 1 and ${FOUND_MAX} photos.`;

  it.each([
    ["a body that isn't a form", "not a form"],
    ["a form without ids", formOf({ other: "1" })],
    ["more ids than allowed", ids(FOUND_MAX + 1)],
  ])("is refused with %s", async (_, body) => {
    const response = await call("POST", "/photos.zip", { body });
    expect(response.status).toBe(400);
    expect(await response.text()).toBe(refusal);
  });

  it.each(["/photos.zip", "/zip-link"])("accepts exactly the most ids at %s", async (path) => {
    expect((await call("POST", path, { body: ids(FOUND_MAX) })).status).toBe(200);
  });

  it("refuses one id too many for a link", async () => {
    const response = await call("POST", "/zip-link", { body: ids(FOUND_MAX + 1) });
    expect(response.status).toBe(400);
    expect(await response.text()).toBe(refusal);
  });

  it("gives a link to everything when the body isn't a form, and never lets it be cached", async () => {
    const response = await call("POST", "/zip-link", { body: "not a form" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toMatch(/^\/download\/[0-9a-f]{32}\.zip$/);
  });
});

describe("a zip link", () => {
  const open = (path: string, method = "GET") => send(path, { method });

  async function link() {
    return (await call("POST", "/zip-link", { body: new FormData() })).text();
  }

  it("is not found for a HEAD request", async () => {
    const url = await link();
    expect((await open(url)).status).toBe(200);
    expect((await open(url, "HEAD")).status).toBe(404);
  });

  it("is not found when its address is percent-encoded", async () => {
    const url = await link();
    const at = "/download/".length;
    const encoded = `${url.slice(0, at)}%${url.charCodeAt(at).toString(16)}${url.slice(at + 1)}`;
    expect((await open(encoded)).status).toBe(404);
  });
});

describe("a host's zip", () => {
  async function hostCookie() {
    const session = crypto.randomUUID();
    const hash = await sha256Hex(new Blob([session]).stream());
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + HOUR_MS).run();
    return `session=${session}`;
  }

  it("adds the guestbook to the whole event but not to chosen photos", async () => {
    const id = await addPhoto();
    await env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES (?, ?, 'Ann', 'Lovely day', ?)").bind(crypto.randomUUID(), eventId, Date.now()).run();
    const cookie = await hostCookie();
    expect(await (await call("GET", "/photos.zip", { cookie })).text()).toContain("Lovely day");
    expect(await (await call("GET", `/photos.zip?ids=${id}`, { cookie })).text()).not.toContain("Lovely day");
  });
});

describe("asking for part of an original", () => {
  const get = (id: string, range: string, withEnv: Env = env) => call("GET", `/photos/${id}/original`, { headers: { range }, withEnv });

  it("sends a single byte", async () => {
    const response = await get(await addPhoto(), "bytes=0-0");
    expect(response.status).toBe(206);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(ORIGINAL.slice(0, 1));
  });

  it("ignores a header that only ends like a byte range", async () => {
    const response = await get(await addPhoto(), "xbytes=0-1");
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(ORIGINAL);
  });

  it("says ranges are accepted when refusing one past the end", async () => {
    const response = await get(await addPhoto(), `bytes=${ORIGINAL.length}-`);
    expect(response.status).toBe(416);
    expect(response.headers.get("accept-ranges")).toBe("bytes");
  });

  it("is not done for a thumbnail, which comes whole", async () => {
    const response = await call("GET", `/photos/${await addPhoto()}/thumb`, { headers: { range: "bytes=0-0" } });
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(THUMB);
  });

  it("is not found when the file is gone", async () => {
    const id = await addPhoto();
    await env.PHOTOS.delete(photoKeys(eventId, id).original);
    expect((await get(id, "bytes=0-1")).status).toBe(404);
  });

  it("is not found when the file goes between being measured and being read", async () => {
    const id = await addPhoto();
    const vanishing = withPhotos({ get: (() => Promise.resolve(null)) as R2Bucket["get"] });
    expect((await get(id, "bytes=0-1", vanishing)).status).toBe(404);
  });
});

describe("an original that is still arriving", () => {
  it("is explained in plain text", async () => {
    const id = await addPhoto();
    await env.DB.prepare("UPDATE photos SET awaiting_original = 1 WHERE id = ?").bind(id).run();
    const response = await call("GET", `/photos/${id}/original`);
    expect(response.status).toBe(409);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });
});
