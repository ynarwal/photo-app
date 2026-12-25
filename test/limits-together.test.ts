import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/index";
import { hashToken } from "../src/core/host-session";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

// Each limit, asked for more than it allows by requests sent at the same time.
const ORIGIN = "https://example.com";
const HOUR_MS = 3600_000;
const GUEST_ID = "11111111-1111-1111-1111-111111111111";
const DIRECT_ENV: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
});
afterEach(() => vi.restoreAllMocks());

async function post(path: string, body: BodyInit | null, headers: Record<string, string> = {}, workerEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${ORIGIN}${path}`, { method: "POST", body, headers }), workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const together = <T>(count: number, send: (n: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, n) => send(n)));
const withStatus = (responses: Response[], status: number) => responses.filter((response) => response.status === status).length;

async function addEvent(plan: "free" | "guests_25", photos = 0) {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('together@example.com', 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(token, Date.now(), plan)
    .first<{ id: number }>();
  const id = row!.id;
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  ).bind(photos, id).run();
  return { id, token };
}

describe("sign-in code guesses sent together", () => {
  const RIGHT_CODE = "000040";
  const BROWSER = "ab".repeat(32);
  // Every guess comes from another address, as a spread-out attacker's would, so only the code's own limit can stop them.
  let guesses = 0;
  const guess = (email: string, n: number) =>
    post("/login/code", new URLSearchParams({ email, code: String(n).padStart(6, "0") }), { cookie: `sign_in_browser=${BROWSER}`, "cf-connecting-ip": `10.2.${Math.floor(guesses / 250)}.${guesses++ % 250}` });

  async function addCode(email: string) {
    await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, code, browser_hash) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), email, Date.now() + HOUR_MS, RIGHT_CODE, await hashToken(BROWSER))
      .run();
  }

  it("refuses the right code once five wrong ones were sent with it", async () => {
    const email = "code-together@example.com";
    await addCode(email);
    const answers = await together(60, (n) => guess(email, n));
    expect(withStatus(answers, 200)).toBe(0);
    expect((await guess(email, Number(RIGHT_CODE))).status).toBe(400);
  });

  it("signs in only once when the right code is sent twice", async () => {
    const email = "code-twice@example.com";
    await addCode(email);
    const answers = await together(2, () => guess(email, Number(RIGHT_CODE)));
    expect(withStatus(answers, 200)).toBe(1);
  });
});

describe("event password guesses sent together", () => {
  const enter = (token: string, password: string) => post(`/e/${token}/password`, new URLSearchParams({ password }), { "cf-connecting-ip": "7.7.7.7" });

  async function addLockedEvent() {
    const { id, token } = await addEvent("guests_25");
    const session = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'together@example.com', ?)").bind(await hashToken(session), Date.now() + HOUR_MS).run();
    const set = await post(`/host/events/${id}/password`, new URLSearchParams({ protect: "1", password: "secret" }), { cookie: `session=${session}` });
    expect(set.status).toBe(303);
    return token;
  }

  it("checks ten wrong passwords and refuses the rest", async () => {
    const token = await addLockedEvent();
    const answers = await together(60, (n) => enter(token, `wrong-${n}`));
    expect(withStatus(answers, 401)).toBe(10);
    expect(withStatus(answers, 429)).toBe(50);
    expect((await enter(token, "secret")).status).toBe(429);
  });

  it("doesn't count right passwords, so a whole party can come in from one address", async () => {
    const token = await addLockedEvent();
    for (let guest = 0; guest < 12; guest++) expect((await enter(token, "secret")).status).toBe(303);
  });
});

describe("photos sent together for the last room in an event", () => {
  const LIMIT = 2_000;
  const FULL = "This event is full, with 2,000 photos. The host can upgrade it or delete photos to make room.";
  const cookie = async (token: string) => ({ cookie: `guest_name=Zoe; ${await signedGuestCookie(token, GUEST_ID)}` });
  const countRows = (table: string, eventId: number) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");

  async function upload(token: string, bytes: Uint8Array<ArrayBuffer>) {
    const body = new FormData();
    body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
    return post(`/e/${token}/photos`, body, await cookie(token));
  }

  async function startDirect(token: string) {
    const body = new FormData();
    for (const [name, value] of Object.entries({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2" })) body.append(name, value);
    return post(`/e/${token}/photos/direct`, body, await cookie(token), DIRECT_ENV);
  }

  it("takes one, and keeps no files of the photos it turns away", async () => {
    const { id, token } = await addEvent("free", LIMIT - 1);
    const answers = await together(5, (n) => upload(token, imageOfSize("image/jpeg", 10 + n)));
    expect(withStatus(answers, 201)).toBe(1);
    const refused = answers.filter((answer) => answer.status === 403);
    expect(await Promise.all(refused.map((answer) => answer.text()))).toEqual([FULL, FULL, FULL, FULL]);
    expect(await countRows("photos", id)).toBe(LIMIT);
    const files = await env.PHOTOS.list({ prefix: `events/${id}/` });
    expect(files.objects).toHaveLength(2);
  });

  it("takes the same photo from everyone who sends it", async () => {
    const { id, token } = await addEvent("free", LIMIT - 1);
    const answers = await together(3, () => upload(token, imageOfSize("image/jpeg", 30)));
    expect(withStatus(answers, 201)).toBe(3);
    expect(await countRows("photos", id)).toBe(LIMIT);
  });

  it("starts one direct upload and turns the rest away", async () => {
    const { id, token } = await addEvent("free", LIMIT - 1);
    const answers = await together(5, () => startDirect(token));
    expect(withStatus(answers, 201)).toBe(1);
    expect(withStatus(answers, 403)).toBe(4);
    expect(await countRows("pending_uploads", id)).toBe(1);
  });
});
