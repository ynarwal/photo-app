import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import worker from "../src/index";
import { photoFiles } from "../src/features/photo-files";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const BUCKET_URL = "https://account.r2.example/bucket";
const ANN_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB_ID = "bbbbbbbb-2222-2222-2222-222222222222";
const DAY_MS = 24 * 60 * 60 * 1000;
const LOCATION_FLAG_MISSING: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: BUCKET_URL, R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FLAG_ON: Env = { ...LOCATION_FLAG_MISSING, FEATURE_FLAG_PHOTO_LOCATION: "on" };
const LOCATION_FLAG_OFF: [string, Env][] = [["missing", LOCATION_FLAG_MISSING], ["off", { ...FLAG_ON, FEATURE_FLAG_PHOTO_LOCATION: "off" }]];

type Link = { url: string; headers: Record<string, string> };
type Started = { id: string; original: Link; thumb: Link; display: Link };
type Files = { original: Uint8Array; thumb: Uint8Array; display: Uint8Array };

const FILES: Files = { original: imageBytes("image/png", [1, 2, 3, 4]), thumb: imageBytes("image/jpeg", [5]), display: imageBytes("image/jpeg", [6, 7]) };

let token = "";
let eventId = 0;

let signedIds: Record<string, string> = {};

const guest = (name: string, id: string) => `guest_name=${name}; ${signedIds[id]}`;

async function addEvent(settings: Record<string, number | string> = {}) {
  token = crypto.randomUUID().replaceAll("-", "");
  signedIds = { [ANN_ID]: await signedGuestCookie(token, ANN_ID), [BOB_ID]: await signedGuestCookie(token, BOB_ID) };
  const columns = { host_email: "direct@example.com", name: "Party", event_date: "2026-06-01", share_token: token, created_at: Date.now(), ...settings };
  const row = await env.DB.prepare(`INSERT INTO events (${Object.keys(columns).join(", ")}) VALUES (${Object.keys(columns).map(() => "?").join(", ")}) RETURNING id`)
    .bind(...Object.values(columns))
    .first<{ id: number }>();
  eventId = row!.id;
}

async function call(method: string, path: string, cookie: string, body: BodyInit | null = null, withEnv = FLAG_ON) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method, headers: { cookie }, body, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function details(files: Files, changes: Record<string, string> = {}) {
  const form = new FormData();
  const fields = { type: "image/png", original_bytes: String(files.original.length), thumb_bytes: String(files.thumb.length), display_bytes: String(files.display.length), album: "", width: "40", height: "30", ...changes };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

async function start(cookie: string, files = FILES, changes: Record<string, string> = {}) {
  const response = await call("POST", "/photos/direct", cookie, details(files, changes));
  expect(response.status).toBe(201);
  return (await response.json()) as Started;
}

// Stands in for the browser sending the files to the links.
async function sendFiles(started: Started, files = FILES) {
  for (const kind of ["original", "thumb", "display"] as const) {
    const key = new URL(started[kind].url).pathname.replace("/bucket/", "");
    await env.PHOTOS.put(key, files[kind]);
  }
}

async function uploadDirect(cookie: string, files = FILES, withEnv = FLAG_ON) {
  const started = await start(cookie, files);
  await sendFiles(started, files);
  const response = await call("POST", `/photos/direct/${started.id}`, cookie, null, withEnv);
  expect(response.status).toBe(201);
  return { startedId: started.id, saved: (await response.json()) as { id: string; pending: boolean } };
}

const countRows = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");
const original = (id: string) => env.PHOTOS.head(`events/${eventId}/${id}/original`);

beforeEach(() => addEvent());
afterEach(() => vi.restoreAllMocks());

describe("with the flag off", () => {
  it("has no direct routes, page marker or extra origin, and reads originals through the Worker", async () => {
    const ann = guest("Ann", ANN_ID);
    const { saved } = await uploadDirect(ann);
    expect((await call("POST", "/photos/direct", ann, details(FILES), env)).status).toBe(404);
    expect((await call("POST", `/photos/direct/${saved.id}`, ann, null, env)).status).toBe(404);
    const page = await call("GET", "", ann, null, env);
    expect(await page.text()).not.toContain("data-direct");
    expect(page.headers.get("content-security-policy")).toContain("connect-src 'self' blob:;");
    const file = await call("GET", `/photos/${saved.id}/original?direct=1`, ann, null, env);
    expect(file.status).toBe(200);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(FILES.original);
  });
});

describe("the guest page with the flag on", () => {
  it("tells the page to send photos direct and lets it reach the bucket", async () => {
    const page = await call("GET", "", guest("Ann", ANN_ID));
    expect(await page.text()).toContain('data-direct="1"');
    expect(page.headers.get("content-security-policy")).toContain("connect-src 'self' blob: https://account.r2.example;");
  });
});

describe("a direct upload", () => {
  it("records the photo with the size and hash of the stored file", async () => {
    const { startedId, saved } = await uploadDirect(guest("Ann", ANN_ID));
    expect(saved).toMatchObject({ id: startedId, pending: false });
    const row = await env.DB.prepare("SELECT guest_name, guest_id, content_type, original_bytes, content_hash, width, height, approved, held FROM photos WHERE id = ?").bind(saved.id).first();
    expect(row).toEqual({
      guest_name: "Ann",
      guest_id: ANN_ID,
      content_type: "image/png",
      original_bytes: 12,
      content_hash: "4353a1de7e0dcc4e87350e22d5c9ee9f3e70e8ce9c31533ec991bee8870c4814",
      width: 40,
      height: 30,
      approved: 1,
      held: 0,
    });
    expect(await countRows("pending_uploads")).toBe(0);
  });

  describe("with a location", () => {
    const SYDNEY = { latitude: "-33.856800", longitude: "151.215300" };
    const NOWHERE = { latitude: null, longitude: null };
    const pendingLocation = (id: string) => env.DB.prepare("SELECT latitude, longitude FROM pending_uploads WHERE id = ?").bind(id).first();
    const savedLocation = (id: string) => env.DB.prepare("SELECT latitude, longitude FROM photos WHERE id = ?").bind(id).first();
    const finish = async (started: Started, cookie: string) => {
      await sendFiles(started);
      expect((await call("POST", `/photos/direct/${started.id}`, cookie)).status).toBe(201);
    };

    it("saves it while the event saves locations", async () => {
      await addEvent({ plan: "guests_50", photo_map: 1 });
      const ann = guest("Ann", ANN_ID);
      const started = await start(ann, FILES, SYDNEY);
      await finish(started, ann);
      expect(await savedLocation(started.id)).toEqual({ latitude: -33.8568, longitude: 151.2153 });
    });

    it("never keeps it, not even until the upload finishes, when the setting is off or the event is free", async () => {
      for (const settings of [{ plan: "guests_50", photo_map: 0 }, { plan: "free", photo_map: 1 }]) {
        await addEvent(settings);
        const ann = guest("Ann", ANN_ID);
        const started = await start(ann, FILES, SYDNEY);
        expect(await pendingLocation(started.id)).toEqual(NOWHERE);
        await finish(started, ann);
        expect(await savedLocation(started.id)).toEqual(NOWHERE);
      }
    });

    it.each(LOCATION_FLAG_OFF)("never keeps it while FEATURE_FLAG_PHOTO_LOCATION is %s", async (_, flagOff) => {
      await addEvent({ plan: "guests_50", photo_map: 1 });
      const ann = guest("Ann", ANN_ID);
      const response = await call("POST", "/photos/direct", ann, details(FILES, SYDNEY), flagOff);
      expect(response.status).toBe(201);
      const started = (await response.json()) as Started;
      expect(await pendingLocation(started.id)).toEqual(NOWHERE);

      const startedWhileOn = await start(ann, FILES, SYDNEY);
      await sendFiles(startedWhileOn);
      expect((await call("POST", `/photos/direct/${startedWhileOn.id}`, ann, null, flagOff)).status).toBe(201);
      expect(await savedLocation(startedWhileOn.id)).toEqual(NOWHERE);
    });

    it("drops it when the host turns the setting off before the upload finishes", async () => {
      await addEvent({ plan: "guests_50", photo_map: 1 });
      const ann = guest("Ann", ANN_ID);
      const started = await start(ann, FILES, SYDNEY);
      await env.DB.prepare("UPDATE events SET photo_map = 0 WHERE id = ?").bind(eventId).run();
      await finish(started, ann);
      expect(await savedLocation(started.id)).toEqual(NOWHERE);
    });
  });

  it("lets a new guest start and finish with the id the event page gave them", async () => {
    const page = await call("GET", "", "guest_name=Cleo");
    const cookie = page.headers.getSetCookie().find((set) => set.startsWith(`guest_id_${token}=`))!.split(";")[0]!;
    const started = await call("POST", "/photos/direct", `guest_name=Cleo; ${cookie}`, details(FILES));
    expect(started.headers.getSetCookie().join()).not.toContain("guest_id_");
    const body = (await started.json()) as Started;
    await sendFiles(body);
    expect((await call("POST", `/photos/direct/${body.id}`, `guest_name=Cleo; ${cookie}`)).status).toBe(201);
  });

  it("records nothing until every file has arrived", async () => {
    const ann = guest("Ann", ANN_ID);
    const started = await start(ann);
    await env.PHOTOS.put(`events/${eventId}/${started.id}/original`, FILES.original);
    expect((await call("POST", `/photos/direct/${started.id}`, ann)).status).toBe(409);
    expect(await countRows("photos")).toBe(0);
    await sendFiles(started);
    expect((await call("POST", `/photos/direct/${started.id}`, ann)).status).toBe(201);
  });

  it("turns down a stored file bigger than the limit, whatever size was promised", async () => {
    const ann = guest("Ann", ANN_ID);
    const started = await start(ann);
    await sendFiles(started, { ...FILES, thumb: imageOfSize("image/jpeg", 2 * 1024 * 1024 + 1) });
    expect((await call("POST", `/photos/direct/${started.id}`, ann)).status).toBe(413);
    expect(await countRows("photos")).toBe(0);
  });

  it("can't be finished by another guest or through another event", async () => {
    const ann = guest("Ann", ANN_ID);
    const started = await start(ann);
    await sendFiles(started);
    expect((await call("POST", `/photos/direct/${started.id}`, guest("Bob", BOB_ID))).status).toBe(404);
    await addEvent();
    expect((await call("POST", `/photos/direct/${started.id}`, guest("Ann", ANN_ID))).status).toBe(404);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE id = ?").bind(started.id).first("n")).toBe(0);
  });

  it("finished twice keeps the one photo and its files", async () => {
    const ann = guest("Ann", ANN_ID);
    const { saved } = await uploadDirect(ann);
    expect((await call("POST", `/photos/direct/${saved.id}`, ann)).status).toBe(404);
    expect(await countRows("photos")).toBe(1);
    expect(await original(saved.id)).not.toBeNull();
  });

  it("finished twice at once keeps the one photo and its files", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ann = guest("Ann", ANN_ID);
    const started = await start(ann);
    await sendFiles(started);
    const answers = await Promise.all([1, 2].map(() => call("POST", `/photos/direct/${started.id}`, ann)));
    expect(answers.some((answer) => answer.status === 201)).toBe(true);
    expect(await countRows("photos")).toBe(1);
    expect(await original(started.id)).not.toBeNull();
  });

  it("of a file the event already has points at the first copy", async () => {
    const { saved: first } = await uploadDirect(guest("Ann", ANN_ID));
    const { saved: second } = await uploadDirect(guest("Bob", BOB_ID));
    expect(second.id).toBe(first.id);
    expect(await countRows("photos")).toBe(1);
    expect((await call("GET", "?mine=1", guest("Bob", BOB_ID)).then((page) => page.text()))).toContain(`/photos/${first.id}/thumb`);
  });

  it("waits for the host when the event asks for approval", async () => {
    await addEvent({ approval_required: 1 });
    const { saved } = await uploadDirect(guest("Ann", ANN_ID));
    expect(saved.pending).toBe(true);
    expect((await call("GET", `/photos/${saved.id}/original?direct=1`, guest("Bob", BOB_ID))).status).toBe(404);
  });

  it("has its stored thumbnail and screen-sized copy checked together when the host turned photo checks on", async () => {
    await addEvent({ plan: "guests_50", flag_photos: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn((_model: string, _input: { images: { base64: string }[] }) => Promise.reject(new Error("no model in tests")));
    const { saved } = await uploadDirect(guest("Ann", ANN_ID), FILES, { ...FLAG_ON, AI: { run } as unknown as Ai });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![1].images.map(({ base64 }) => base64)).toEqual([btoa("ÿØÿ\u0005"), btoa("ÿØÿ\u0006\u0007")]);
    expect(saved.pending).toBe(true);
  });
});

describe("asking for links", () => {
  it("is turned down for the same reasons as an upload", async () => {
    const ann = guest("Ann", ANN_ID);
    const statusOf = async (cookie: string, changes: Record<string, string>) => (await call("POST", "/photos/direct", cookie, details(FILES, changes))).status;
    expect(await statusOf("", {})).toBe(403);
    expect(await statusOf(ann, { type: "text/html" })).toBe(415);
    expect(await statusOf(ann, { original_bytes: String(25 * 1024 * 1024 + 1) })).toBe(413);
    expect(await statusOf(ann, { thumb_bytes: "0" })).toBe(413);
    expect(await statusOf(ann, { display_bytes: "lots" })).toBe(413);
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Other', ?) RETURNING id").bind(eventId, Date.now()).first<number>("id");
    await addEvent();
    expect(await statusOf(guest("Ann", ANN_ID), { album: String(album) })).toBe(400);
    expect(await countRows("pending_uploads")).toBe(0);
    await addEvent({ just_me: 1 });
    expect(await statusOf(guest("Ann", ANN_ID), {})).toBe(403);
  });

  it("holds no room when it is turned down", async () => {
    const ann = guest("Ann", ANN_ID);
    const other = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('o@example.com', 'Other', '2026-06-01', ?, ?) RETURNING id").bind(crypto.randomUUID(), Date.now()).first<number>("id");
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Theirs', ?) RETURNING id").bind(other, Date.now()).first<number>("id");
    expect((await call("POST", "/photos/direct", ann, details(FILES, { album: String(album) }))).status).toBe(400);
    expect(await countRows("pending_uploads")).toBe(0);

    const addPhotos = env.DB.prepare("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500) INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) SELECT ?1 || i, ?1, 'Ann', ?2, 'image/png', ?3 FROM n");
    await addPhotos.bind(eventId, ANN_ID, Date.now()).run();
    expect((await call("POST", "/photos/direct", ann, details(FILES))).status).toBe(429);
    expect(await countRows("pending_uploads")).toBe(0);
    await start(guest("Bob", BOB_ID));
    expect(await countRows("pending_uploads")).toBe(1);
  });

  it("counts unfinished uploads towards the hourly limit", async () => {
    await env.DB.prepare(
      "INSERT INTO pending_uploads (id, event_id, guest_id, content_type, created_at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500) SELECT 'limit-' || i, ?, ?, 'image/png', ? FROM n",
    )
      .bind(eventId, ANN_ID, Date.now())
      .run();
    expect((await call("POST", "/photos/direct", guest("Ann", ANN_ID), details(FILES))).status).toBe(429);
    expect((await call("POST", "/photos/direct", guest("Bob", BOB_ID), details(FILES))).status).toBe(201);
  });

  it("turns down a form far bigger than a photo's details, before reading it", async () => {
    const headers = { cookie: guest("Ann", ANN_ID), "content-type": "multipart/form-data; boundary=zzz", "content-length": String(1024 * 1024) };
    const refused = await worker.fetch(new Request(`${ORIGIN}/e/${token}/photos/direct`, { method: "POST", headers, body: "x" }), FLAG_ON, createExecutionContext());
    expect(refused.status).toBe(413);
    expect(await countRows("pending_uploads")).toBe(0);
  });
});

describe("reading an original direct", () => {
  it("redirects to a five-minute link that isn't cached, for the original only", async () => {
    const { saved } = await uploadDirect(guest("Ann", ANN_ID));
    const response = await call("GET", `/photos/${saved.id}/original?direct=1`, guest("Bob", BOB_ID));
    expect(response.status).toBe(302);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const link = new URL(response.headers.get("location")!);
    expect(link.origin + link.pathname).toBe(`${BUCKET_URL}/events/${eventId}/${saved.id}/original`);
    expect(link.searchParams.get("X-Amz-Expires")).toBe("300");
    for (const path of ["original", "original?download=1", "thumb?direct=1", "display?direct=1"]) {
      const file = await call("GET", `/photos/${saved.id}/${path}`, guest("Bob", BOB_ID));
      await file.arrayBuffer();
      expect(file.status, path).toBe(200);
    }
  });
});

describe("the nightly job", () => {
  it("clears uploads that were never finished, with their files, and leaves newer ones", async () => {
    const ann = guest("Ann", ANN_ID);
    const [old, fresh] = [await start(ann), await start(ann)];
    await sendFiles(old);
    await sendFiles(fresh);
    const { saved } = await uploadDirect(ann);
    await env.DB.prepare("UPDATE pending_uploads SET created_at = ? WHERE id = ?").bind(Date.now() - DAY_MS - 1, old.id).run();
    await photoFiles.scheduled!(env);
    expect(await original(old.id)).toBeNull();
    expect(await original(fresh.id)).not.toBeNull();
    expect(await original(saved.id)).not.toBeNull();
    expect(await countRows("pending_uploads")).toBe(1);
  });

  it("never asks R2 to delete more files at once than it accepts", async () => {
    const R2_DELETE_MAX = 1000;
    await env.DB.prepare(
      "INSERT INTO pending_uploads (id, event_id, guest_id, content_type, created_at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 600) SELECT 'stale-' || i, ?, ?, 'image/png', ? FROM n",
    )
      .bind(eventId, ANN_ID, Date.now() - DAY_MS - 1)
      .run();
    const strictBucket = new Proxy(env.PHOTOS, {
      get(target, property) {
        if (property === "delete") {
          return async (keys: string[]) => {
            if (keys.length > R2_DELETE_MAX) throw new Error("delete: too many keys");
            await target.delete(keys);
          };
        }
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await photoFiles.scheduled!(Object.create(env, { PHOTOS: { value: strictBucket } }));
    expect(await countRows("pending_uploads")).toBe(0);
  });
});

describe("finishing someone else's upload", () => {
  it("is refused without a name or without the id the upload was started with", async () => {
    const started = await start(guest("Ann", ANN_ID));
    await sendFiles(started);
    const finish = async (cookie: string) => (await call("POST", `/photos/direct/${started.id}`, cookie)).status;
    expect(await finish("")).toBe(403);
    expect(await finish("guest_name=Ann")).toBe(403);
    expect(await finish(guest("Ann", BOB_ID))).toBe(404);
    expect(await countRows("photos")).toBe(0);
    expect(await finish(guest("Ann", ANN_ID))).toBe(201);
  });

  it("is refused more than an hour after it was started", async () => {
    const started = await start(guest("Ann", ANN_ID));
    await sendFiles(started);
    await env.DB.prepare("UPDATE pending_uploads SET created_at = ? WHERE id = ?").bind(Date.now() - 61 * 60_000, started.id).run();
    expect((await call("POST", `/photos/direct/${started.id}`, guest("Ann", ANN_ID))).status).toBe(404);
    expect(await countRows("photos")).toBe(0);
  });
});

describe("a host starting a direct upload with no guest id", () => {
  it("is given a signed one for the event", async () => {
    const session = crypto.randomUUID();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session))), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, "direct@example.com", Date.now() + 3600_000).run();
    const response = await call("POST", "/photos/direct", `session=${session}`, details(FILES));
    expect(response.status).toBe(201);
    const cookie = response.headers.getSetCookie().find((set) => set.startsWith(`guest_id_${token}=`))?.split(";")[0] ?? "";
    const id = cookie.split("=")[1]?.split(".")[0] ?? "";
    expect(cookie).toBe(await signedGuestCookie(token, id));
  });
});
