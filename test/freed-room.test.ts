import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FREE_LIMIT = 2000;
const PAID_LIMIT = 2500;

let token = "";
let eventId = 0;
const jpeg = (name: string) => new File([imageBytes("image/jpeg", [1])], name, { type: "image/jpeg" });

async function addEvent(plan: string): Promise<void> {
  token = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('room@example.com', 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(token, Date.now(), plan)
    .first<number>("id");
  eventId = id!;
}

async function fillEvent(photos: number): Promise<void> {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'room-' || ?1 || '-' || i, ?1, 'Old', 'image/jpeg', 1 FROM n`,
  ).bind(eventId, photos).run();
}

async function call(method: string, path: string, body: BodyInit | null, withEnv: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = { cookie: `guest_name=Ann; ${await signedGuestCookie(token, ANN)}`, ...(body instanceof Uint8Array ? { "content-length": String(body.length) } : {}) };
  const response = await worker.fetch(new Request<unknown, IncomingRequestCfProperties>(`https://example.com/e/${token}${path}`, { method, headers, body }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

const clipDetails = () => form({ type: "video/mp4", original_bytes: "3", clip_bytes: "0", duration_ms: "9000", thumb: jpeg("thumb.jpg"), display: jpeg("display.jpg") });
const photoDetails = () => form({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2" });

async function addClip(video: Uint8Array<ArrayBuffer>): Promise<{ finishAgain: () => Promise<Response>; saved: string }> {
  const { id } = await (await call("POST", "/clips", clipDetails())).json<{ id: string }>();
  const { etag } = await (await call("PUT", `/clips/${id}/original/1`, video)).json<{ etag: string }>();
  const finish = () => call("POST", `/clips/${id}`, JSON.stringify({ original: [etag], clip: [] }));
  const saved = await (await finish()).json<{ id: string }>();
  return { finishAgain: finish, saved: saved.id };
}

async function addPhotoDirect(): Promise<string> {
  const { id } = await (await call("POST", "/photos/direct", photoDetails(), DIRECT)).json<{ id: string }>();
  const files = { original: imageBytes("image/png", [1, 2, 3, 4]), thumb: imageBytes("image/jpeg", [5]), display: imageBytes("image/jpeg", [6, 7]) };
  for (const [kind, bytes] of Object.entries(files)) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, bytes);
  return (await (await call("POST", `/photos/direct/${id}`, null, DIRECT)).json<{ id: string }>()).id;
}

const VIDEO = new Uint8Array([1, 2, 3]);
const OTHER_VIDEO = new Uint8Array([4, 5, 6]);

describe("room in a nearly full event", () => {
  beforeEach(() => addEvent("guests_25"));
  afterEach(() => vi.restoreAllMocks());

  it("is given back when a guest adds a video the event already has", async () => {
    const first = await addClip(VIDEO);
    await fillEvent(PAID_LIMIT - 20);
    expect((await addClip(VIDEO)).saved).toBe(first.saved);
    const other = await addClip(OTHER_VIDEO);
    expect(other.saved).not.toBe(first.saved);
  });

  it("is given back without losing the answer when the phone asks again", async () => {
    const first = await addClip(VIDEO);
    const second = await addClip(VIDEO);
    const again = await second.finishAgain();
    expect(again.status).toBe(201);
    expect(await again.json()).toMatchObject({ id: first.saved });
  });

  it("isn't handed out twice when the first video is deleted and the phone asks again", async () => {
    const first = await addClip(VIDEO);
    const second = await addClip(VIDEO);
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(first.saved).run();
    await fillEvent(PAID_LIMIT);
    expect((await second.finishAgain()).status).toBe(403);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(PAID_LIMIT);
  });

  it("still counts that video towards the guest's hourly limit", async () => {
    await addClip(VIDEO);
    await addClip(VIDEO);
    await env.DB.prepare("UPDATE photos SET created_at = 1, guest_id = NULL WHERE event_id = ?").bind(eventId).run();
    await fillEvent(481);
    await env.DB.prepare("UPDATE photos SET created_at = ?, guest_id = ? WHERE id LIKE 'room-%' AND event_id = ?").bind(Date.now(), ANN, eventId).run();
    expect((await call("POST", "/clips", clipDetails())).status).toBe(429);
  });

  it("is given back when a video's picture can't be stored, because the phone never hears of that upload", async () => {
    await fillEvent(PAID_LIMIT - 10);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const photos = new Proxy(env.PHOTOS, {
      get: (target, name) => {
        if (name === "put") return () => Promise.reject(new Error("R2 is down"));
        return Reflect.get(target, name).bind(target);
      },
    });
    const failed = await call("POST", "/clips", clipDetails(), { ...env, PHOTOS: photos }).catch(() => null);
    expect(failed?.status ?? 500).toBe(500);
    expect((await call("POST", "/clips", clipDetails())).status).toBe(201);
  });

  it("is given back when a guest sends a photo straight to storage that the event already has", async () => {
    await addEvent("free");
    const first = await addPhotoDirect();
    await fillEvent(FREE_LIMIT - 2);
    expect(await addPhotoDirect()).toBe(first);
    expect((await call("POST", "/photos/direct", photoDetails(), DIRECT)).status).toBe(201);
  });

  describe("held by an upload straight to storage that failed", () => {
    const BOB = "bbbbbbbb-2222-2222-2222-222222222222";
    const png = () => new File([imageBytes("image/png", [9, 9])], "a.png", { type: "image/png" });

    async function startedWithTheLastRoom(): Promise<string> {
      await addEvent("free");
      await fillEvent(FREE_LIMIT - 1);
      return (await (await call("POST", "/photos/direct", photoDetails(), DIRECT)).json<{ id: string }>()).id;
    }

    it("goes to the same photo when the phone sends it through the server instead", async () => {
      const id = await startedWithTheLastRoom();
      expect((await call("POST", "/photos", form({ original: png(), thumb: jpeg("thumb.jpg"), gave_up: id }))).status).toBe(201);
    });

    it("goes to the same photo when the phone starts it again", async () => {
      const id = await startedWithTheLastRoom();
      const again = photoDetails();
      again.append("gave_up", id);
      expect((await call("POST", "/photos/direct", again, DIRECT)).status).toBe(201);
    });

    it("isn't used twice when the phone gave up on a photo and then finishes it anyway", async () => {
      const id = await startedWithTheLastRoom();
      for (const kind of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, imageBytes(kind === "original" ? "image/png" : "image/jpeg", [1, 2, 3, 4]));
      expect((await call("POST", "/photos", form({ original: png(), thumb: jpeg("thumb.jpg"), gave_up: id }))).status).toBe(201);
      expect((await call("POST", `/photos/direct/${id}`, null, DIRECT)).status).toBe(403);
      expect(await env.DB.prepare("SELECT COUNT(*) AS photos FROM photos WHERE event_id = ?").bind(eventId).first()).toEqual({ photos: FREE_LIMIT });
    });

    it("stays held when another guest says so", async () => {
      const id = await startedWithTheLastRoom();
      await env.DB.prepare("UPDATE pending_uploads SET guest_id = ? WHERE id = ?").bind(BOB, id).run();
      expect((await call("POST", "/photos", form({ original: png(), thumb: jpeg("thumb.jpg"), gave_up: id }))).status).toBe(403);
    });
  });

  it("goes to a photo sent through the server too", async () => {
    await addClip(VIDEO);
    await fillEvent(PAID_LIMIT - 20);
    await addClip(VIDEO);
    const photo = form({ original: new File([imageBytes("image/png", [9, 9])], "a.png", { type: "image/png" }), thumb: jpeg("thumb.jpg") });
    expect((await call("POST", "/photos", photo)).status).toBe(201);
  });

  it("is kept for an upload that is still on its way", async () => {
    await fillEvent(PAID_LIMIT - 10);
    expect((await call("POST", "/clips", clipDetails())).status).toBe(201);
    expect((await call("POST", "/clips", clipDetails())).status).toBe(403);
  });
});
