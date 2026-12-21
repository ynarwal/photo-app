import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

const ORIGIN = "https://example.com";
const BUCKET_URL = "https://account.r2.example/bucket";
const ANN_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB_ID = "bbbbbbbb-2222-2222-2222-222222222222";
const MAX_BYTES = 25 * 1024 * 1024;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: BUCKET_URL, R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const SPLIT: Env = { ...env, FEATURE_FLAG_SMALL_COPIES_FIRST: "on" };
const SPLIT_DIRECT: Env = { ...DIRECT, FEATURE_FLAG_SMALL_COPIES_FIRST: "on" };

const ORIGINAL = new Uint8Array([1, 2, 3, 4, 5, 6]);
// What a phone might claim. The server keeps it only until the real original arrives.
const DECLARED_HASH = "ab".repeat(32);
const DECLARED_BYTES = 9;

type Link = { url: string; headers: Record<string, string> };
type Saved = { id: string; pending: boolean; awaitingOriginal: boolean };

let token = "";
let eventId = 0;

const guest = (name: string, id: string) => `guest_name=${name}; guest_id_${token}=${id}`;
const ann = () => guest("Ann", ANN_ID);
const bob = () => guest("Bob", BOB_ID);

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('split@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});
afterEach(() => vi.restoreAllMocks());

async function call(method: string, path: string, cookie: string, body: BodyInit | null, withEnv: Env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method, headers: { cookie }, body, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function sha256(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function smallCopies(hash = DECLARED_HASH, bytes = DECLARED_BYTES) {
  const form = new FormData();
  form.append("thumb", new File([new Uint8Array([7])], "thumb.jpg", { type: "image/jpeg" }));
  form.append("display", new File([new Uint8Array([8, 9])], "display.jpg", { type: "image/jpeg" }));
  form.append("type", "image/png");
  form.append("original_bytes", String(bytes));
  form.append("original_hash", hash);
  return form;
}

function whole(original = ORIGINAL) {
  const form = new FormData();
  form.append("original", new File([original], "photo.png", { type: "image/png" }));
  form.append("thumb", new File([new Uint8Array([7])], "thumb.jpg", { type: "image/jpeg" }));
  form.append("display", new File([new Uint8Array([8, 9])], "display.jpg", { type: "image/jpeg" }));
  return form;
}

function originalForm(original = ORIGINAL) {
  const form = new FormData();
  form.append("original", new File([original], "photo.png", { type: "image/png" }));
  return form;
}

async function addSmallCopies(cookie: string, withEnv = SPLIT, hash = DECLARED_HASH): Promise<Saved> {
  const response = await call("POST", "/photos", cookie, smallCopies(hash), withEnv);
  expect(response.status).toBe(201);
  return (await response.json()) as Saved;
}

const photoRow = (id: string) => env.DB.prepare("SELECT awaiting_original, original_bytes, content_hash FROM photos WHERE id = ?").bind(id).first();
const originalKey = (id: string) => `events/${eventId}/${id}/original`;

describe("a photo sent through the Worker without its original", () => {
  it("is in the event straight away, awaiting its original, with what the phone declared", async () => {
    const saved = await addSmallCopies(ann());
    expect(saved).toMatchObject({ pending: false, awaitingOriginal: true });
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 1, original_bytes: DECLARED_BYTES, content_hash: DECLARED_HASH });
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
    const page = await call("GET", "", bob(), null, SPLIT);
    expect(await page.text()).toContain(saved.id);
    expect((await call("GET", `/photos/${saved.id}/thumb`, bob(), null, SPLIT)).status).toBe(200);
  });

  it("is complete once its original arrives, with the size and hash the server measured", async () => {
    const saved = await addSmallCopies(ann());
    const sent = await call("POST", `/photos/${saved.id}/original`, ann(), originalForm(), SPLIT);
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ id: saved.id, complete: true });
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: await sha256(ORIGINAL) });
    const file = await call("GET", `/photos/${saved.id}/original`, ann(), null, SPLIT);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(ORIGINAL);
  });

  it("needs its display copy, a real hash and a size within the limit", async () => {
    const noDisplay = smallCopies();
    noDisplay.delete("display");
    expect((await call("POST", "/photos", ann(), noDisplay, SPLIT)).status).toBe(400);
    expect((await call("POST", "/photos", ann(), smallCopies("not-a-hash"), SPLIT)).status).toBe(400);
    expect((await call("POST", "/photos", ann(), smallCopies(DECLARED_HASH, MAX_BYTES + 1), SPLIT)).status).toBe(413);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
  });

  it("keeps an empty hash when another photo in the event already has the real one", async () => {
    const first = await call("POST", "/photos", bob(), whole(), SPLIT);
    const firstId = ((await first.json()) as Saved).id;
    const saved = await addSmallCopies(ann());
    expect((await call("POST", `/photos/${saved.id}/original`, ann(), originalForm(), SPLIT)).status).toBe(200);
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: null });
    expect(await photoRow(firstId)).toMatchObject({ content_hash: await sha256(ORIGINAL) });
  });
});

describe("with the flag off", () => {
  it("refuses a photo without its original in a way the phone can tell, and takes it whole", async () => {
    const refused = await call("POST", "/photos", ann(), smallCopies(), env);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ sendWhole: true });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
    const sent = await call("POST", "/photos", ann(), whole(), env);
    expect(sent.status).toBe(201);
    const saved = (await sent.json()) as Saved;
    expect(saved.awaitingOriginal).toBe(false);
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: await sha256(ORIGINAL) });
  });

  it("hands out all three direct links and ignores the declared hash", async () => {
    const started = await call("POST", "/photos/direct", ann(), directDetails(), DIRECT);
    expect(Object.keys(await started.json())).toEqual(["id", "original", "thumb", "display"]);
  });

  it("still lets a photo started with the flag on get its original and complete", async () => {
    const saved = await addSmallCopies(ann());
    const sent = await call("POST", `/photos/${saved.id}/original`, ann(), originalForm(), env);
    expect(sent.status).toBe(200);
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: await sha256(ORIGINAL) });
  });

  it("finishes a direct photo started with the flag on in two steps, then takes its original", async () => {
    const started = await startDirect(ann());
    const saved = await finishDirect(ann(), started, DIRECT);
    expect(saved.awaitingOriginal).toBe(true);
    const link = await call("POST", `/photos/${saved.id}/original-link`, ann(), bytesForm(ORIGINAL.length), DIRECT);
    expect(link.status).toBe(200);
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, DIRECT)).status).toBe(200);
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: await sha256(ORIGINAL) });
  });
});

describe("the guest page", () => {
  it("tells the phone to send small copies first only while the flag is on", async () => {
    expect(await (await call("GET", "", ann(), null, SPLIT)).text()).toContain('data-split="1"');
    expect(await (await call("GET", "", ann(), null, env)).text()).not.toContain("data-split");
  });
});

function directDetails() {
  const form = new FormData();
  const fields = { type: "image/png", original_bytes: String(DECLARED_BYTES), thumb_bytes: "1", display_bytes: "2", original_hash: DECLARED_HASH };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

function bytesForm(bytes: number) {
  const form = new FormData();
  form.append("bytes", String(bytes));
  return form;
}

type Started = { id: string; thumb: Link; display: Link; original?: Link };

async function startDirect(cookie: string): Promise<Started> {
  const response = await call("POST", "/photos/direct", cookie, directDetails(), SPLIT_DIRECT);
  expect(response.status).toBe(201);
  return (await response.json()) as Started;
}

async function finishDirect(cookie: string, started: Started, withEnv = SPLIT_DIRECT): Promise<Saved> {
  await env.PHOTOS.put(`events/${eventId}/${started.id}/thumb`, new Uint8Array([7]));
  await env.PHOTOS.put(`events/${eventId}/${started.id}/display`, new Uint8Array([8, 9]));
  const response = await call("POST", `/photos/direct/${started.id}`, cookie, null, withEnv);
  expect(response.status).toBe(201);
  return (await response.json()) as Saved;
}

describe("a photo sent straight to R2 without its original", () => {
  it("gets links for its small copies only, and is recorded awaiting its original", async () => {
    const started = await startDirect(ann());
    expect(started.original).toBeUndefined();
    expect(started.thumb.url).toContain(`/thumb?`);
    const saved = await finishDirect(ann(), started);
    expect(saved).toMatchObject({ id: started.id, awaitingOriginal: true });
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 1, original_bytes: DECLARED_BYTES, content_hash: DECLARED_HASH });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM pending_uploads WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
  });

  it("gets a five-minute link for its original, then is complete with what R2 holds", async () => {
    const saved = await finishDirect(ann(), await startDirect(ann()));
    const link = await call("POST", `/photos/${saved.id}/original-link`, ann(), bytesForm(ORIGINAL.length), SPLIT_DIRECT);
    expect(link.status).toBe(200);
    const { url, headers } = (await link.json()) as Link;
    expect(url).toContain(`${BUCKET_URL}/${originalKey(saved.id)}?`);
    expect(headers).toEqual({ "content-type": "image/png", "if-none-match": "*" });
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    const arrived = await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT);
    expect(await arrived.json()).toEqual({ id: saved.id, complete: true });
    expect(await photoRow(saved.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: await sha256(ORIGINAL) });
    const again = await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT);
    expect(again.status).toBe(200);
  });

  it("gets no link for an original over 25 MB, or when direct storage is off", async () => {
    const saved = await finishDirect(ann(), await startDirect(ann()));
    expect((await call("POST", `/photos/${saved.id}/original-link`, ann(), bytesForm(MAX_BYTES + 1), SPLIT_DIRECT)).status).toBe(413);
    expect((await call("POST", `/photos/${saved.id}/original-link`, ann(), bytesForm(ORIGINAL.length), SPLIT)).status).toBe(404);
  });

  it("refuses and deletes an original over 25 MB, and keeps waiting for a proper one", async () => {
    const saved = await finishDirect(ann(), await startDirect(ann()));
    await env.PHOTOS.put(originalKey(saved.id), new Uint8Array(MAX_BYTES + 1));
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT)).status).toBe(413);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
    expect(await photoRow(saved.id)).toMatchObject({ awaiting_original: 1 });
  });

  it("says so when the original isn't there yet", async () => {
    const saved = await finishDirect(ann(), await startDirect(ann()));
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT)).status).toBe(409);
    expect(await photoRow(saved.id)).toMatchObject({ awaiting_original: 1 });
  });
});

describe("the original's routes", () => {
  it("answer only an uploader of the photo", async () => {
    const saved = await finishDirect(ann(), await startDirect(ann()));
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    for (const cookie of [bob(), "guest_name=Cat"]) {
      expect((await call("POST", `/photos/${saved.id}/original-link`, cookie, bytesForm(ORIGINAL.length), SPLIT_DIRECT)).status).toBe(404);
      expect((await call("POST", `/photos/${saved.id}/original-arrived`, cookie, null, SPLIT_DIRECT)).status).toBe(404);
      expect((await call("POST", `/photos/${saved.id}/original`, cookie, originalForm(new Uint8Array([9])), SPLIT_DIRECT)).status).toBe(404);
    }
    expect(await photoRow(saved.id)).toMatchObject({ awaiting_original: 1 });
    expect(await env.PHOTOS.head(originalKey(saved.id))).not.toBeNull();
  });

  it("hand out nothing more once the photo is complete", async () => {
    const saved = await addSmallCopies(ann());
    await call("POST", `/photos/${saved.id}/original`, ann(), originalForm(), SPLIT_DIRECT);
    const link = await call("POST", `/photos/${saved.id}/original-link`, ann(), bytesForm(ORIGINAL.length), SPLIT_DIRECT);
    expect(await link.json()).toEqual({ id: saved.id, complete: true });
    const replaced = await call("POST", `/photos/${saved.id}/original`, ann(), originalForm(new Uint8Array([9])), SPLIT_DIRECT);
    expect(await replaced.json()).toEqual({ id: saved.id, complete: true });
    expect(new Uint8Array(await (await env.PHOTOS.get(originalKey(saved.id)))!.arrayBuffer())).toEqual(ORIGINAL);
  });

  it("delete an original that arrives after its photo was deleted", async () => {
    const saved = await addSmallCopies(ann());
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(saved.id).run();
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT)).status).toBe(404);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
  });

  it("delete the original when its photo is deleted while the original is being checked", async () => {
    const saved = await addSmallCopies(ann());
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    const get = env.PHOTOS.get.bind(env.PHOTOS);
    vi.spyOn(env.PHOTOS, "get").mockImplementation(async (key: string, options?: R2GetOptions) => {
      await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(saved.id).run();
      return get(key, options) as never;
    });
    expect((await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT)).status).toBe(404);
    expect(await env.PHOTOS.head(originalKey(saved.id))).toBeNull();
  });

  it("answer complete when another uploader's copy completed the photo while this one was checked", async () => {
    const saved = await addSmallCopies(ann());
    await env.PHOTOS.put(originalKey(saved.id), ORIGINAL);
    const get = env.PHOTOS.get.bind(env.PHOTOS);
    vi.spyOn(env.PHOTOS, "get").mockImplementation(async (key: string, options?: R2GetOptions) => {
      await env.DB.prepare("UPDATE photos SET awaiting_original = 0 WHERE id = ?").bind(saved.id).run();
      return get(key, options) as never;
    });
    const arrived = await call("POST", `/photos/${saved.id}/original-arrived`, ann(), null, SPLIT_DIRECT);
    expect(await arrived.json()).toEqual({ id: saved.id, complete: true });
    expect(await env.PHOTOS.head(originalKey(saved.id))).not.toBeNull();
  });

  it("leave alone the original of an upload that hasn't finished", async () => {
    const started = (await (await call("POST", "/photos/direct", ann(), directDetails(), DIRECT)).json()) as Started;
    await env.PHOTOS.put(originalKey(started.id), ORIGINAL);
    expect((await call("POST", `/photos/${started.id}/original-arrived`, bob(), null, SPLIT_DIRECT)).status).toBe(404);
    expect(await env.PHOTOS.head(originalKey(started.id))).not.toBeNull();
  });
});

describe("a second guest sending the same file", () => {
  it("becomes an uploader of the waiting photo and can deliver its original", async () => {
    const hash = await sha256(ORIGINAL);
    const first = await addSmallCopies(ann(), SPLIT, hash);
    const known = await call("POST", "/photos/known", bob(), JSON.stringify({ hash }), SPLIT);
    expect(await known.json()).toMatchObject({ known: true, id: first.id, awaitingOriginal: true });
    const second = await addSmallCopies(bob(), SPLIT, hash);
    expect(second).toMatchObject({ id: first.id, awaitingOriginal: true });
    const sent = await call("POST", `/photos/${first.id}/original`, bob(), originalForm(), SPLIT);
    expect(await sent.json()).toEqual({ id: first.id, complete: true });
    expect(await photoRow(first.id)).toEqual({ awaiting_original: 0, original_bytes: ORIGINAL.length, content_hash: hash });
    const late = await call("POST", `/photos/${first.id}/original-arrived`, ann(), null, SPLIT);
    expect(await late.json()).toEqual({ id: first.id, complete: true });
  });

  it("doesn't replace an original another uploader already stored", async () => {
    const hash = await sha256(ORIGINAL);
    const first = await addSmallCopies(ann(), SPLIT, hash);
    await addSmallCopies(bob(), SPLIT, hash);
    await env.PHOTOS.put(originalKey(first.id), ORIGINAL);
    await call("POST", `/photos/${first.id}/original`, bob(), originalForm(new Uint8Array([9, 9])), SPLIT);
    expect(new Uint8Array(await (await env.PHOTOS.get(originalKey(first.id)))!.arrayBuffer())).toEqual(ORIGINAL);
    expect(await photoRow(first.id)).toMatchObject({ awaiting_original: 0, content_hash: hash });
  });

  it("gets the other guest's photo when that one went in while theirs was being stored", async () => {
    const winner = crypto.randomUUID();
    const put = env.PHOTOS.put.bind(env.PHOTOS);
    vi.spyOn(env.PHOTOS, "put").mockImplementation(async (...args: Parameters<R2Bucket["put"]>) => {
      await env.DB.prepare("INSERT OR IGNORE INTO photos (id, event_id, guest_name, content_type, created_at, content_hash, awaiting_original) VALUES (?, ?, 'Ann', 'image/png', ?, ?, 1)")
        .bind(winner, eventId, Date.now(), DECLARED_HASH)
        .run();
      return put(...args);
    });
    const saved = await addSmallCopies(bob());
    expect(saved).toMatchObject({ id: winner, awaitingOriginal: true });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(1);
  });

  it("is told a complete photo needs nothing more", async () => {
    const first = await call("POST", "/photos", ann(), whole(), SPLIT);
    const firstId = ((await first.json()) as Saved).id;
    const second = await addSmallCopies(bob(), SPLIT, await sha256(ORIGINAL));
    expect(second).toMatchObject({ id: firstId, awaitingOriginal: false });
  });
});
