import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import worker from "../src/index";

const ORIGIN = "https://example.com";
const OWNER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const NIGHTLY = { cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} };

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

async function hash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const storageDown: Env = Object.create(env, {
  PHOTOS: {
    value: new Proxy(env.PHOTOS, {
      get(target, property) {
        if (property === "delete") return () => Promise.reject(new Error("storage is down"));
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }),
  },
});

async function eventWithPhoto() {
  const token = crypto.randomUUID().replaceAll("-", "");
  const { id: eventId } = (await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2099-01-01', ?, ?) RETURNING id").bind(`${token}@example.com`, token, Date.now()).first<{ id: number }>())!;
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES (?, ?, 'Sam', ?, 'image/jpeg', ?)").bind(id, eventId, OWNER, Date.now()).run();
  const files = ["original", "thumb", "display"].map((kind) => `events/${eventId}/${id}/${kind}`);
  for (const file of files) await env.PHOTOS.put(file, "x");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(token), `${token}@example.com`, Date.now() + 3600_000).run();
  return { token, eventId, id, files, host: `session=${token}`, guest: `guest_name=Sam; guest_id_${token}=${OWNER}` };
}

async function send(path: string, method: string, cookie: string, withEnv: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request<unknown, IncomingRequestCfProperties>(`${ORIGIN}${path}`, { method, headers: { cookie }, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const filesLeft = async (files: string[]) => (await Promise.all(files.map((file) => env.PHOTOS.head(file)))).filter((file) => file !== null).length;
const runNightly = (withEnv: Env = env) => worker.scheduled(NIGHTLY as unknown as ScheduledController, withEnv);

it.each(["host", "guest"] as const)("a photo the %s deletes while storage is down is gone at once, and its files go that night", async (who) => {
  const event = await eventWithPhoto();
  const cookie = event[who];
  expect((await send(`/e/${event.token}/photos/${event.id}/delete`, "POST", cookie, storageDown)).status).toBe(204);
  expect((await send(`/e/${event.token}/photos/${event.id}/thumb`, "GET", cookie)).status).toBe(404);
  expect(await (await send(`/e/${event.token}`, "GET", cookie)).text()).not.toContain(event.id);
  expect(await filesLeft(event.files)).toBe(3);

  await runNightly();
  expect(await filesLeft(event.files)).toBe(0);
});

it("a photo deleted from the host's review list while storage is down goes the same way", async () => {
  const { eventId, id, files, host } = await eventWithPhoto();
  await env.DB.prepare("UPDATE photos SET approved = 0 WHERE id = ?").bind(id).run();
  const answer = await send(`/host/events/${eventId}/review/${id}/delete`, "POST", host, storageDown);
  expect(answer.status).toBe(303);
  await runNightly();
  expect(await filesLeft(files)).toBe(0);
});

it("the files are tried again the next night when storage is still down", async () => {
  const { token, id, files, host } = await eventWithPhoto();
  await send(`/e/${token}/photos/${id}/delete`, "POST", host, storageDown);
  await runNightly(storageDown).catch(() => {});
  expect(await filesLeft(files)).toBe(3);
  await runNightly();
  expect(await filesLeft(files)).toBe(0);
});

it("a delete that goes well leaves nothing for the nightly job", async () => {
  const { token, id, files, host } = await eventWithPhoto();
  expect((await send(`/e/${token}/photos/${id}/delete`, "POST", host)).status).toBe(204);
  expect(await filesLeft(files)).toBe(0);
  expect(await env.DB.prepare("SELECT id FROM pending_uploads WHERE id = ?").bind(id).first()).toBeNull();
});

it("a photo another guest added too keeps its files through the night", async () => {
  const { token, eventId, id, files, guest } = await eventWithPhoto();
  await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(id, OTHER).run();
  expect((await send(`/e/${token}/photos/${id}/delete`, "POST", guest)).status).toBe(204);
  await runNightly();
  expect(await filesLeft(files)).toBe(3);
  expect(await env.DB.prepare("SELECT guest_id FROM photos WHERE id = ? AND event_id = ?").bind(id, eventId).first("guest_id")).toBe(OTHER);
});
