import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import worker from "../src/index";
import { Waits, heldEnv } from "./waits";

const PHOTO = "11111111-2222-3333-4444-555555555555";
let token = "";
let eventId = 0;

beforeEach(async () => {
  vi.restoreAllMocks();
  token = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2099-06-01', ?, ?) RETURNING id").bind(token, Date.now()).first<number>("id");
  eventId = id!;
  await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(PHOTO).run();
});

async function addPhoto(approved = 1) {
  await env.PHOTOS.put(`events/${eventId}/${PHOTO}/thumb`, "thumb-bytes");
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ann', 'image/png', ?, ?)").bind(PHOTO, eventId, Date.now(), approved).run();
}

async function get(path: string, headers: Record<string, string> = {}, withEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`https://example.com/e/${token}${path}`, { headers }), withEnv, ctx);
  const text = await response.text();
  await waitOnExecutionContext(ctx);
  return { status: response.status, text, etag: response.headers.get("etag") };
}

const thumb = (headers?: Record<string, string>) => get(`/photos/${PHOTO}/thumb`, headers);

it("fetches a thumbnail once, whether or not the event was seen before", async () => {
  await addPhoto();
  const reads = vi.spyOn(env.PHOTOS, "get");
  for (const time of ["first", "second"]) {
    reads.mockClear();
    expect(await thumb(), time).toMatchObject({ status: 200, text: "thumb-bytes" });
    expect(reads, time).toHaveBeenCalledTimes(1);
  }
});

it("answers 304 for a thumbnail the phone has", async () => {
  await addPhoto();
  const { etag } = await thumb();
  expect((await thumb({ "if-none-match": etag! })).status).toBe(304);
});

it("shows nothing once the visitor may not see it", async () => {
  await addPhoto();
  expect((await thumb()).status).toBe(200);
  const closings = [
    "UPDATE photos SET approved = 0 WHERE event_id = ?",
    "UPDATE events SET password_hash = 'hash', password_salt = 'salt' WHERE id = ?",
    "UPDATE events SET expires_at = 1 WHERE id = ?",
  ];
  for (const sql of closings) {
    await env.DB.prepare(sql).bind(eventId).run();
    const answer = await thumb();
    expect(answer.status, sql).not.toBe(200);
    expect(answer.text, sql).not.toContain("thumb-bytes");
  }
});

it("closes a file it fetched for a visitor who may not see it", async () => {
  await get("");
  await env.DB.prepare("UPDATE events SET password_hash = 'hash', password_salt = 'salt' WHERE id = ?").bind(eventId).run();
  const closed = vi.fn();
  const file = { body: new ReadableStream({ cancel: closed }) } as R2ObjectBody;
  vi.spyOn(env.PHOTOS, "get").mockResolvedValueOnce(file);
  expect((await thumb()).status).toBe(401);
  await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
});

it("asks again when the file was not there yet but the photo is", async () => {
  await get("");
  await addPhoto();
  const reads = vi.spyOn(env.PHOTOS, "get").mockResolvedValueOnce(null);
  expect(await thumb()).toMatchObject({ status: 200, text: "thumb-bytes" });
  expect(reads).toHaveBeenCalledTimes(2);
});

it("takes one wait once the server has seen the event, and two before that", async () => {
  await addPhoto();
  const waitsFor = async () => {
    const waits = new Waits();
    expect((await get(`/photos/${PHOTO}/thumb`, {}, heldEnv(env, waits) as Env)).status).toBe(200);
    return waits.rounds.length;
  };
  expect(await waitsFor()).toBe(2);
  expect(await waitsFor()).toBe(1);
});
