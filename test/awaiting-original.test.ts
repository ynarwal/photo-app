import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { downloadSummary } from "../src/core/zip";

const ORIGIN = "https://example.com";
const HOST = "awaiting@example.com";
const MB = 1024 * 1024;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };

let token = "";
let eventId = 0;
let ready = "";
let waiting = "";

async function hash(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signInHost() {
  const session = `tok-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(session), HOST, Date.now() + 3600_000).run();
  return `session=${session}`;
}

async function addPhoto(id: string, awaitingOriginal: number, originalBytes: number) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes, awaiting_original) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?)")
    .bind(id, eventId, Date.now(), originalBytes, awaitingOriginal)
    .run();
  for (const kind of ["thumb", "display", "original"]) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, `${kind}-of-${id}`);
}

type Call = { method?: string; headers?: Record<string, string>; body?: BodyInit | null };

async function call(path: string, { method = "GET", headers = {}, body = null }: Call = {}, withEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, { method, headers, body, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const asGuest = { headers: { cookie: "guest_name=Bob" } };

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(HOST, token, Date.now())
    .first<{ id: number }>();
  eventId = row?.id ?? 0;
  ready = crypto.randomUUID();
  waiting = crypto.randomUUID();
  await addPhoto(ready, 0, 2 * MB);
  await addPhoto(waiting, 1, 3 * MB);
});

async function expectStillArriving(response: Response, form: string) {
  expect(response.status, form).toBe(409);
  expect(await response.text(), form).toBe("Full size still arriving.");
  expect(response.headers.get("cache-control"), form).toBe("private, no-store");
  expect(response.headers.get("x-robots-tag"), form).toBe("noindex, noimageindex");
}

describe("a photo awaiting its original", () => {
  it("answers 409 for its full size in every form, while its thumbnail and display copy still load", async () => {
    const base = `/e/${token}/photos/${waiting}`;
    await expectStillArriving(await call(`${base}/original`, asGuest), "plain");
    await expectStillArriving(await call(`${base}/original?download=1`, asGuest), "download");
    await expectStillArriving(await call(`${base}/original?direct=1`, asGuest, DIRECT), "direct");
    await expectStillArriving(await call(`${base}/original`, { headers: { cookie: "guest_name=Bob", range: "bytes=0-3" } }), "ranged");
    for (const kind of ["thumb", "display"]) {
      const response = await call(`${base}/${kind}`, asGuest);
      expect(response.status, kind).toBe(200);
      expect(await response.text(), kind).toBe(`${kind}-of-${waiting}`);
    }
  });

  it("still serves a complete photo's full size", async () => {
    const response = await call(`/e/${token}/photos/${ready}/original`, asGuest);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(`original-of-${ready}`);
    expect((await call(`/e/${token}/photos/${ready}/original?direct=1`, asGuest, DIRECT)).status).toBe(302);
  });

  it("answers 409 on a password-protected event too, which reads the photo without the preload", async () => {
    await env.DB.prepare("UPDATE events SET password_hash = 'hash', password_salt = 'salt' WHERE id = ?").bind(eventId).run();
    const host = { headers: { cookie: await signInHost() } };
    await expectStillArriving(await call(`/e/${token}/photos/${waiting}/original`, host), "password");
    expect((await call(`/e/${token}/photos/${ready}/original`, host)).status).toBe(200);
  });

  it("is 404, not 409, for a visitor who may not see it", async () => {
    await env.DB.prepare("UPDATE photos SET approved = 0 WHERE id = ?").bind(waiting).run();
    expect((await call(`/e/${token}/photos/${waiting}/original`, asGuest)).status).toBe(404);
  });
});

async function zipBody(response: Response) {
  expect(response.status).toBe(200);
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(response.headers.get("content-length")).toBe(String(bytes.byteLength));
  return new TextDecoder().decode(bytes);
}

describe("the zips", () => {
  it("leave out photos awaiting their original, from every route", async () => {
    await env.DB.prepare("UPDATE events SET download_token = ? WHERE id = ?").bind(token, eventId).run();
    const zips = {
      all: await call(`/e/${token}/photos.zip`, asGuest),
      selected: await call(`/e/${token}/photos.zip?ids=${ready},${waiting}`, asGuest),
      found: await call(`/e/${token}/photos.zip`, { method: "POST", headers: { cookie: "guest_name=Bob" }, body: new URLSearchParams({ ids: `${ready},${waiting}` }) }),
      link: await call(`/download/${token}.zip`),
    };
    for (const [route, response] of Object.entries(zips)) {
      const body = await zipBody(response);
      expect(body, route).toContain(`original-of-${ready}`);
      expect(body, route).not.toContain(`original-of-${waiting}`);
    }
  });
});

describe("the grid's tiles", () => {
  function openButton(html: string, id: string) {
    return html.match(new RegExp(`<button type="button" class="open" data-id="${id}"[^>]*>`))?.[0] ?? "";
  }

  it("mark a photo awaiting its original, so Save can say its full size is still arriving", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, asGuest)).text();
    expect(openButton(page, waiting)).toContain('data-awaiting="1"');
    expect(openButton(page, ready)).not.toBe("");
    expect(openButton(page, ready)).not.toContain("data-awaiting");
  });

  it("mark it in the tiles fetched for photos that just arrived too", async () => {
    const fragment = await (await exports.default.fetch(`${ORIGIN}/e/${token}?fragment=1&ids=${waiting},${ready}`, asGuest)).text();
    expect(openButton(fragment, waiting)).toContain('data-awaiting="1"');
    expect(openButton(fragment, ready)).not.toContain("data-awaiting");
  });
});

describe("the download summary on the event page", () => {
  it("counts only the photos the zip will hold", async () => {
    const page = await exports.default.fetch(`${ORIGIN}/e/${token}`, asGuest);
    const html = await page.text();
    expect(html).toContain(downloadSummary(1, 2 * MB));
    expect(html).toContain('id="download-sheet" class="sheet" aria-labelledby="download-title" data-count="1"');
  });
});
