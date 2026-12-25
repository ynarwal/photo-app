import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
let uploadCount = 0;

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

async function upload(token: string, cookie: string, album = "") {
  const body = new FormData();
  body.append("original", jpeg(50 + ++uploadCount));
  body.append("thumb", jpeg(3));
  body.append("album", album);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `${cookie}; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

function post(path: string, cookie: string, fields: Record<string, string> = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body, headers: { cookie }, redirect: "manual" });
}

const get = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });

describe("Approve all", () => {
  it("leaves a photo that arrived after the host opened the page waiting", async () => {
    const token = "b3".repeat(16);
    const id = await makeEvent("aa@example.com", token);
    const host = await signIn("aa@example.com");
    await post(`/host/events/${id}/approval`, host, { approval: "1" });
    const seen = (await (await upload(token, "guest_name=Ann")).json()) as { id: string };

    const page = await (await get(`/host/events/${id}`, host)).text();
    const form = /<form method="post" action="([^"]*\/review\/[^"]*)"[^>]*>(?:(?!<\/form>).)*Approve all/s.exec(page)!;
    const fields: Record<string, string> = {};
    for (const input of form[0].matchAll(/<input[^>]*>/g)) fields[/name="([^"]*)"/.exec(input[0])![1]!] = /value="([^"]*)"/.exec(input[0])![1]!;

    const unseen = (await (await upload(token, "guest_name=Bob")).json()) as { id: string };
    expect(page).not.toContain(unseen.id);
    expect((await post(form[1]!, host, fields)).status).toBe(303);

    const status = (photo: string, as: string) => get(`/e/${token}/photos/${photo}/thumb`, as).then((r) => r.status);
    expect(await status(seen.id, "guest_name=Cat")).toBe(200);
    expect(await status(unseen.id, "guest_name=Cat"), "a photo the host never saw is hidden from other guests").toBe(404);
  });
});
