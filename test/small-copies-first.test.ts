import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { storeNewPhoto, type NewPhoto } from "../src/features/photo-files/queries";

const ORIGIN = "https://example.com";
const BUCKET_URL = "https://account.r2.example/bucket";
const ANN_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB_ID = "bbbbbbbb-2222-2222-2222-222222222222";
const CAT_ID = "cccccccc-3333-3333-3333-333333333333";
const MB = 1024 * 1024;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: BUCKET_URL, R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const DIRECT_SPLIT: Env = { ...DIRECT, FEATURE_FLAG_SMALL_COPIES_FIRST: "on" };
const WORKER_SPLIT: Env = { ...env, FEATURE_FLAG_SMALL_COPIES_FIRST: "on" };

const encode = (text: string) => new TextEncoder().encode(text);
const ORIGINAL = encode("the original photo");
const THUMB = encode("t");
const DISPLAY = encode("dd");

type Link = { url: string; headers: Record<string, string> };
type Saved = { id: string; pending: boolean; awaitingOriginal: boolean };

let token = "";
let eventId = 0;

const guest = (name: string, id: string, eventToken = token) => `guest_name=${name}; guest_id_${eventToken}=${id}`;
const ann = () => guest("Ann", ANN_ID);
const bob = () => guest("Bob", BOB_ID);

async function sha256(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function addEvent() {
  const eventToken = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('split@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(eventToken, Date.now())
    .first<{ id: number }>();
  return { eventToken, id: row!.id };
}

beforeEach(async () => {
  const added = await addEvent();
  token = added.eventToken;
  eventId = added.id;
});
afterEach(() => vi.restoreAllMocks());

async function call(method: string, path: string, cookie: string, body: BodyInit | null = null, withEnv: Env = env, eventToken = token) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${eventToken}${path}`, { method, headers: { cookie }, body, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function form(fields: Record<string, string | File>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return body;
}

const keyOf = (link: Link) => new URL(link.url).pathname.replace("/bucket/", "");
const originalKey = (id: string) => `events/${eventId}/${id}/original`;
const photoRow = (id: string) => env.DB.prepare("SELECT awaiting_original, content_hash, original_bytes FROM photos WHERE id = ?").bind(id).first();

async function startDirect(cookie: string, hash: string | null, withEnv = DIRECT_SPLIT) {
  const fields = { type: "image/png", original_bytes: String(ORIGINAL.length), thumb_bytes: String(THUMB.length), display_bytes: String(DISPLAY.length) };
  const response = await call("POST", "/photos/direct", cookie, form(hash === null ? fields : { ...fields, original_hash: hash }), withEnv);
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string; original?: Link; thumb: Link; display: Link };
}

async function addDirect(cookie: string, hash: string | null, withEnv = DIRECT_SPLIT) {
  const started = await startDirect(cookie, hash, withEnv);
  await env.PHOTOS.put(keyOf(started.thumb), THUMB);
  await env.PHOTOS.put(keyOf(started.display), DISPLAY);
  if (started.original) await env.PHOTOS.put(keyOf(started.original), ORIGINAL);
  const response = await call("POST", `/photos/direct/${started.id}`, cookie, null, withEnv);
  expect(response.status).toBe(201);
  return (await response.json()) as Saved;
}

function smallCopies(hash: string, changes: Record<string, string | File> = {}) {
  return form({
    type: "image/png",
    original_hash: hash,
    original_bytes: String(ORIGINAL.length),
    thumb: new File([THUMB], "thumb.jpg", { type: "image/jpeg" }),
    display: new File([DISPLAY], "display.jpg", { type: "image/jpeg" }),
    ...changes,
  });
}

async function addThroughWorker(cookie: string, hash: string) {
  const response = await call("POST", "/photos", cookie, smallCopies(hash), WORKER_SPLIT);
  expect(response.status).toBe(201);
  return (await response.json()) as Saved;
}

async function sendOriginalDirect(cookie: string, id: string, bytes = ORIGINAL, withEnv = DIRECT) {
  const linked = await call("POST", `/photos/${id}/original-link`, cookie, form({ bytes: String(bytes.length) }), withEnv);
  expect(linked.status).toBe(200);
  const link = (await linked.json()) as Link;
  expect(link.headers).toEqual({ "content-type": "image/png", "if-none-match": "*" });
  await env.PHOTOS.put(keyOf(link), bytes);
  return call("POST", `/photos/${id}/original-arrived`, cookie, null, withEnv);
}

const sendOriginalThroughWorker = (cookie: string, id: string, file: File, withEnv: Env = env) => call("POST", `/photos/${id}/original`, cookie, form({ original: file }), withEnv);
const pngOriginal = (bytes = ORIGINAL) => new File([bytes], "photo.png", { type: "image/png" });

async function expectComplete(response: Response) {
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ complete: true });
}

async function expectServedAndZipped(id: string) {
  const file = await call("GET", `/photos/${id}/original`, ann());
  expect(file.status).toBe(200);
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(ORIGINAL);
  const zip = await call("GET", "/photos.zip", ann());
  expect(new TextDecoder().decode(await zip.arrayBuffer())).toContain("the original photo");
}

describe("the event page", () => {
  it("marks the file picker to send small copies first only with the flag on", async () => {
    expect(await (await call("GET", "", ann(), null, WORKER_SPLIT)).text()).toContain('data-split="1"');
    expect(await (await call("GET", "", ann())).text()).not.toContain("data-split");
  });
});

describe("starting a direct upload", () => {
  it("with the flag on and a hash, keeps the declared hash and size and hands out no link for the original", async () => {
    const hash = await sha256(ORIGINAL);
    const started = await startDirect(ann(), hash);
    expect(Object.keys(started).sort()).toEqual(["display", "id", "thumb"]);
    const pending = await env.DB.prepare("SELECT declared_hash, declared_original_bytes FROM pending_uploads WHERE id = ?").bind(started.id).first();
    expect(pending).toEqual({ declared_hash: hash, declared_original_bytes: ORIGINAL.length });
  });

  it("with the flag off, or without a valid hash, hands out all three links and keeps nothing declared", async () => {
    const flagOff = await startDirect(ann(), await sha256(ORIGINAL), DIRECT);
    const badHash = await startDirect(ann(), "ABC");
    for (const started of [flagOff, badHash]) {
      expect(Object.keys(started).sort()).toEqual(["display", "id", "original", "thumb"]);
      const pending = await env.DB.prepare("SELECT declared_hash, declared_original_bytes FROM pending_uploads WHERE id = ?").bind(started.id).first();
      expect(pending).toEqual({ declared_hash: null, declared_original_bytes: null });
    }
  });
});

describe("finishing a direct upload that sent its small copies first", () => {
  it("adds the photo awaiting its original, with the declared hash and size", async () => {
    const hash = await sha256(ORIGINAL);
    const saved = await addDirect(ann(), hash);
    expect(saved.awaitingOriginal).toBe(true);
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 1, content_hash: hash, original_bytes: ORIGINAL.length });
    expect((await call("GET", `/photos/${saved.id}/original`, ann())).status).toBe(409);
    expect(await (await call("GET", "", ann())).text()).toContain(saved.id);
  });

  it("finishes even after the flag is switched off, because the pending upload remembers", async () => {
    const started = await startDirect(ann(), await sha256(ORIGINAL));
    await env.PHOTOS.put(keyOf(started.thumb), THUMB);
    await env.PHOTOS.put(keyOf(started.display), DISPLAY);
    const response = await call("POST", `/photos/direct/${started.id}`, ann(), null, DIRECT);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ awaitingOriginal: true });
  });

  it("refuses to finish until both small copies are there", async () => {
    const started = await startDirect(ann(), await sha256(ORIGINAL));
    await env.PHOTOS.put(keyOf(started.thumb), THUMB);
    expect((await call("POST", `/photos/direct/${started.id}`, ann(), null, DIRECT_SPLIT)).status).toBe(409);
  });

  it("answers awaitingOriginal false for a photo sent in one shot", async () => {
    expect((await addDirect(ann(), null)).awaitingOriginal).toBe(false);
  });
});

describe("a Worker upload of the small copies", () => {
  it("adds the photo awaiting its original with the flag on, storing only the small copies", async () => {
    const hash = await sha256(ORIGINAL);
    const saved = await addThroughWorker(ann(), hash);
    expect(saved.awaitingOriginal).toBe(true);
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 1, content_hash: hash, original_bytes: ORIGINAL.length });
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
    expect(await env.PHOTOS.head(`events/${eventId}/${saved.id}/thumb`)).not.toBeNull();
    expect(await env.PHOTOS.head(`events/${eventId}/${saved.id}/display`)).not.toBeNull();
  });

  it("points a photo that lost the race to add the same file at the winner, still awaiting its original", async () => {
    const hash = await sha256(ORIGINAL);
    const winner = await addThroughWorker(ann(), hash);
    const loserId = crypto.randomUUID();
    const loser: NewPhoto = { id: loserId, eventId, guestName: "Bob", guestId: BOB_ID, contentType: "image/png", originalBytes: ORIGINAL.length, albumId: null, pending: false, held: false, flag: Promise.resolve(null), contentHash: hash, width: null, height: null, takenAt: null, coordinates: null, awaitingOriginal: true };
    const thumb = new File([THUMB], "thumb.jpg", { type: "image/jpeg" });

    const copy = await storeNewPhoto(env, loser, { original: null, thumb, display: null });

    expect(copy).toMatchObject({ id: winner.id, awaiting_original: 1 });
    expect(await env.PHOTOS.head(`events/${eventId}/${loserId}/thumb`)).toBeNull();
  });

  it("asks for the whole photo with the flag off", async () => {
    const response = await call("POST", "/photos", ann(), smallCopies(await sha256(ORIGINAL)));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ sendWhole: true });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
  });

  it("refuses a form with a part missing or wrong, or a body bigger than the small copies need", async () => {
    const hash = await sha256(ORIGINAL);
    const refusals: [FormData, number][] = [
      [smallCopies("not-a-hash"), 400],
      [smallCopies(hash, { display: "none" }), 400],
      [smallCopies(hash, { display: new File([DISPLAY], "display.png", { type: "image/png" }) }), 415],
      [smallCopies(hash, { type: "text/plain" }), 415],
      [smallCopies(hash, { original_bytes: String(25 * MB + 1) }), 413],
    ];
    for (const [body, status] of refusals) expect((await call("POST", "/photos", ann(), body, WORKER_SPLIT)).status).toBe(status);

    const padded = new Response(smallCopies(hash, { padding: "x".repeat(8 * MB) }));
    const bytes = await padded.arrayBuffer();
    const headers = { cookie: ann(), "content-type": padded.headers.get("content-type") ?? "", "content-length": String(bytes.byteLength) };
    const ctx = createExecutionContext();
    const tooBig = await worker.fetch(new Request(`${ORIGIN}/e/${token}/photos`, { method: "POST", headers, body: bytes }), WORKER_SPLIT, ctx);
    await waitOnExecutionContext(ctx);
    expect(tooBig.status).toBe(413);
  });

  it("answers awaitingOriginal false for a photo sent in one shot", async () => {
    const response = await call("POST", "/photos", ann(), form({ original: pngOriginal(), thumb: new File([THUMB], "t.jpg", { type: "image/jpeg" }) }), WORKER_SPLIT);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ awaitingOriginal: false });
  });
});

describe("the AI check on a photo sent small copies first", () => {
  it("reads the thumbnail from the first step, through the Worker and direct", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    await env.DB.prepare("UPDATE events SET plan = 'guests_50', flag_photos = 1 WHERE id = ?").bind(eventId).run();
    const flagged = { nudity: { type: "noul", noul: 0.9 }, suggestive: { type: "noul", noul: 0 }, violence: { type: "noul", noul: 0 }, hate: { type: "noul", noul: 0 } };
    const run = vi.fn(async () => ({ answers: flagged }));
    const withAi = (base: Env) => ({ ...base, AI: { run } }) as unknown as Env;
    const throughWorker = await call("POST", "/photos", ann(), smallCopies(await sha256(ORIGINAL)), withAi(WORKER_SPLIT));
    expect(await throughWorker.json()).toMatchObject({ pending: true, awaitingOriginal: true });
    expect(await addDirect(bob(), await sha256(encode("another photo")), withAi(DIRECT_SPLIT))).toMatchObject({ pending: true, awaitingOriginal: true });
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("the original arriving later", () => {
  it("completes through its direct link after the flag is switched off, and then downloads", async () => {
    const saved = await addDirect(ann(), await sha256(ORIGINAL));
    await expectComplete(await sendOriginalDirect(ann(), saved.id, ORIGINAL, DIRECT));
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, content_hash: await sha256(ORIGINAL), original_bytes: ORIGINAL.length });
    await expectServedAndZipped(saved.id);
  });

  it("completes through the Worker after the flag is switched off, and then downloads", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    await expectComplete(await sendOriginalThroughWorker(ann(), saved.id, pngOriginal()));
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, content_hash: await sha256(ORIGINAL), original_bytes: ORIGINAL.length });
    await expectServedAndZipped(saved.id);
  });

  it("stores the real hash when it differs from the declared one", async () => {
    const saved = await addThroughWorker(ann(), await sha256(encode("something else")));
    await expectComplete(await sendOriginalThroughWorker(ann(), saved.id, pngOriginal()));
    expect(await photoRow(saved.id)).toMatchObject({ awaiting_original: 0, content_hash: await sha256(ORIGINAL) });
  });

  it("leaves the hash empty when another photo in the event already has the real one", async () => {
    const whole = await call("POST", "/photos", bob(), form({ original: pngOriginal(), thumb: new File([THUMB], "t.jpg", { type: "image/jpeg" }) }));
    expect(whole.status).toBe(201);
    const saved = await addThroughWorker(ann(), await sha256(encode("something else")));
    await expectComplete(await sendOriginalThroughWorker(ann(), saved.id, pngOriginal()));
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, content_hash: null, original_bytes: ORIGINAL.length });
  });

  it("can come from a second guest who added the same file, and the first guest's later call still succeeds", async () => {
    const hash = await sha256(ORIGINAL);
    const first = await addDirect(ann(), hash);
    const second = await addThroughWorker(bob(), hash);
    expect(second).toMatchObject({ id: first.id, awaitingOriginal: true });
    const known = await call("POST", "/photos/known", guest("Cat", CAT_ID), JSON.stringify({ hash }));
    expect(await known.json()).toMatchObject({ known: true, id: first.id, awaitingOriginal: true });

    await expectComplete(await sendOriginalDirect(bob(), first.id));
    await expectComplete(await call("POST", `/photos/${first.id}/original-arrived`, ann(), null, DIRECT));
    await expectComplete(await sendOriginalThroughWorker(ann(), first.id, pngOriginal()));
    expect((await call("POST", `/photos/${first.id}/original-link`, ann(), form({ bytes: "4" }), DIRECT)).status).toBe(404);
  });

  it("keeps an original already there when the Worker route gets another", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    await expectComplete(await sendOriginalThroughWorker(ann(), saved.id, pngOriginal(encode("a different file"))));
    const stored = await env.PHOTOS.get(originalKey(saved.id));
    expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(ORIGINAL);
    expect(await photoRow(saved.id)).toMatchObject({ content_hash: await sha256(ORIGINAL) });
  });

  it("removes an original that lands after its photo was deleted", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(saved.id).run();
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann())).status).toBe(404);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
  });

  it("removes an original whose photo is deleted while it is being stored", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    const realPut = env.PHOTOS.put.bind(env.PHOTOS);
    vi.spyOn(env.PHOTOS, "put").mockImplementation(async (...args: Parameters<typeof realPut>) => {
      await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(saved.id).run();
      return realPut(...args);
    });
    expect((await sendOriginalThroughWorker(ann(), saved.id, pngOriginal())).status).toBe(404);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
  });

  it("refuses an original over 25 MB and removes it", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    await env.PHOTOS.put(originalKey(saved.id), new Uint8Array(25 * MB + 1));
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann())).status).toBe(413);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
    expect(await photoRow(saved.id)).toMatchObject({ awaiting_original: 1 });
  });

  it("answers 409 when the original isn't there yet", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    const response = await call("POST", `/photos/${saved.id}/original-arrived`, ann());
    expect(response.status).toBe(409);
    expect(await response.text()).toBe("The photo didn’t arrive.");
  });
});

describe("the original routes", () => {
  it("answer 404 to anyone but an uploader, and through another event's link", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    const other = await addEvent();
    const strangers = [
      { cookie: bob(), eventToken: token },
      { cookie: "guest_name=Dan", eventToken: token },
      { cookie: guest("Ann", ANN_ID, other.eventToken), eventToken: other.eventToken },
    ];
    for (const { cookie, eventToken } of strangers) {
      expect((await call("POST", `/photos/${saved.id}/original-link`, cookie, form({ bytes: "4" }), DIRECT, eventToken)).status).toBe(404);
      expect((await call("POST", `/photos/${saved.id}/original-arrived`, cookie, null, env, eventToken)).status).toBe(404);
      expect((await call("POST", `/photos/${saved.id}/original`, cookie, form({ original: pngOriginal() }), env, eventToken)).status).toBe(404);
    }
    expect(await env.PHOTOS.head(originalKey(saved.id))).not.toBeNull();
    expect(await photoRow(saved.id)).toMatchObject({ awaiting_original: 1 });
  });

  it("give no link for a complete photo, or without direct storage, and refuse a bad size", async () => {
    const whole = await addDirect(ann(), null, DIRECT);
    expect((await call("POST", `/photos/${whole.id}/original-link`, ann(), form({ bytes: "4" }), DIRECT)).status).toBe(404);
    const saved = await addThroughWorker(ann(), await sha256(encode("another photo")));
    expect((await call("POST", `/photos/${saved.id}/original-link`, ann(), form({ bytes: "4" }))).status).toBe(404);
    for (const bytes of ["0", String(25 * MB + 1), "lots"]) {
      expect((await call("POST", `/photos/${saved.id}/original-link`, ann(), form({ bytes }), DIRECT)).status).toBe(413);
    }
  });

  it("refuse a Worker original of another type, a missing file, or one over 25 MB", async () => {
    const saved = await addThroughWorker(ann(), await sha256(ORIGINAL));
    const path = `/photos/${saved.id}/original`;
    expect((await call("POST", path, ann(), form({ original: new File([ORIGINAL], "photo.jpg", { type: "image/jpeg" }) }))).status).toBe(415);
    expect((await call("POST", path, ann(), form({ other: "x" }))).status).toBe(400);
    expect((await sendOriginalThroughWorker(ann(), saved.id, pngOriginal(new Uint8Array(25 * MB + 1)))).status).toBe(413);
    const ctx = createExecutionContext();
    const headers = { cookie: ann(), "content-type": "multipart/form-data; boundary=zzz", "content-length": String(30 * MB) };
    const huge = await worker.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method: "POST", headers, body: "x" }), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(huge.status).toBe(413);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
  });
});
