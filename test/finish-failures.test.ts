import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FILES = ["display", "original", "thumb"];

let token = "";
let eventId = 0;

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  token = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2099-06-01', ?, ?) RETURNING id").bind(token, Date.now()).first<number>("id");
  eventId = id!;
});
afterEach(() => vi.restoreAllMocks());

async function post(path: string, body: FormData | null = null, withEnv = DIRECT) {
  const ctx = createExecutionContext();
  const init = { method: "POST", headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, ANN)}` }, body };
  const response = await worker.fetch(new Request(`https://example.com/e/${token}${path}`, init), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function sendPhoto(): Promise<string> {
  const form = new FormData();
  for (const [name, value] of Object.entries({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2" })) form.append(name, value);
  const started = await post("/photos/direct", form);
  expect(started.status).toBe(201);
  const { id } = (await started.json()) as { id: string };
  for (const file of FILES) await env.PHOTOS.put(`events/${eventId}/${id}/${file}`, imageBytes(file === "original" ? "image/png" : "image/jpeg", new TextEncoder().encode(file)));
  return id;
}

const count = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");
const storedFiles = async () => (await env.PHOTOS.list({ prefix: `events/${eventId}/` })).objects.map(({ key }) => key.split("/").pop()).sort();

// The database, losing the first write whose SQL has `sql` in it.
function failingOnce(sql: string): Env {
  let hasFailed = false;
  let isNext = false;
  const db = new Proxy(env.DB, {
    get(target, property) {
      if (property === "prepare") {
        return (text: string) => {
          if (text.includes(sql)) isNext = true;
          return target.prepare(text);
        };
      }
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => {
          if (hasFailed || !isNext) return target.batch(statements);
          hasFailed = true;
          return Promise.reject(new Error("Network connection lost."));
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { ...DIRECT, DB: db };
}

describe("finishing a photo sent straight to storage", () => {
  it.each(["INSERT OR IGNORE INTO photos ", "INTO event_guests"])("keeps its files and can be tried again when the write of %s fails", async (sql) => {
    const id = await sendPhoto();
    const failing = failingOnce(sql);
    expect((await post(`/photos/direct/${id}`, null, failing)).status).toBe(500);
    expect(await storedFiles()).toEqual(FILES);
    expect(await count("pending_uploads")).toBe(1);
    expect(await count("photos")).toBe(0);

    expect((await post(`/photos/direct/${id}`, null, failing)).status).toBe(201);
    expect(await storedFiles()).toEqual(FILES);
    expect(await count("photos")).toBe(1);
  });
});

describe("a guest who trips the plan's limit", () => {
  it("still gets the host an email when their photo can't be stored", async () => {
    const guests = Array.from({ length: 30 }, (_, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, `guest-${i}`, i));
    await env.DB.batch(guests);
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(eventId).run();
    const claimed = () => env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(eventId).first<Record<string, unknown>>();
    const before = await claimed();
    const sent = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({ id: "email" }));
    vi.stubGlobal("fetch", sent);
    vi.spyOn(env.PHOTOS, "put").mockRejectedValue(new Error("storage is down"));
    const form = new FormData();
    form.append("original", new File([imageBytes("image/png", [1, 2, 3])], "a.png", { type: "image/png" }));
    form.append("thumb", new File([imageBytes("image/jpeg", [4])], "t.jpg", { type: "image/jpeg" }));
    expect((await post("/photos", form, { ...env, RESEND_API_KEY: "key" } as Env)).status).toBe(500);
    vi.unstubAllGlobals();
    expect(await claimed()).not.toEqual(before);
  });
});
