import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runDigests, runRecaps } from "../src/index";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
let uploadCount = 0;

afterEach(() => vi.restoreAllMocks());

async function signIn(email: string) {
  const token = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function makeEvent(email: string, token: string, date = "2026-06-01", createdAt = Date.now()) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', ?, ?, ?, ?, 'guests_50') RETURNING id",
  )
    .bind(email, date, token, createdAt, createdAt + 365 * DAY)
    .first<{ id: number }>();
  return row!.id;
}

const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

function upload(token: string, cookie: string, album = "") {
  const body = new FormData();
  body.append("original", jpeg(50 + ++uploadCount));
  body.append("thumb", jpeg(3));
  body.append("album", album);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
}

function post(path: string, cookie: string, fields: Record<string, string> = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body, headers: { cookie }, redirect: "manual" });
}

const get = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });
const mockEmail = () => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
const mail = (sent: ReturnType<typeof mockEmail>, i = 0) => JSON.parse(String((sent.mock.calls[i]![1] as RequestInit).body)) as { subject: string; text: string; html: string };

describe("guest emails about an invite-only event", () => {
  it.each([["digest", runDigests], ["recap", runRecaps]] as const)("the %s has no pictures that can't load", async (kind, run) => {
    const token = (kind === "digest" ? "b7" : "b8").repeat(16);
    const now = Date.now();
    const date = new Date(now - 5 * DAY).toISOString().slice(0, 10);
    const id = await makeEvent(`${kind}@example.com`, token, date, now - 20 * DAY);
    const host = await signIn(`${kind}@example.com`);
    const photo = (await (await upload(token, host)).json()) as { id: string };
    await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${photo.id}/star`, { method: "POST", headers: { cookie: host } });
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'g@example.com', ?, 0, 0)")
      .bind(id, crypto.randomUUID().replaceAll("-", ""))
      .run();
    expect((await post(`/host/events/${id}/invite-only`, host, { invite_only: "1" })).status).toBe(303);

    const sent = mockEmail();
    await run(env, now + 1000);
    const html = sent.mock.calls.map((_, i) => mail(sent, i).html).find((it) => it.includes(token))!;
    vi.restoreAllMocks();
    expect(html, "the email still says what is new and links to the event").toContain(`/e/${token}`);
    const pictures = [...html.matchAll(/<img src="http:\/\/localhost:8787([^"]+)"/g)].map((m) => m[1]!);
    const statuses = await Promise.all(pictures.map(async (path) => (await get(path, "")).status));
    expect(statuses.filter((status) => status !== 200), "pictures in the email an inbox can't load").toEqual([]);
  });
});
