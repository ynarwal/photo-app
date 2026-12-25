import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST = "host@example.com";
const jpeg = (size: number) => new File([new Uint8Array(size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), HOST, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function setup(token: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(HOST, "Party", "2026-06-01", token, Date.now())
    .run();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` },
  });
  return ((await res.json()) as { id: string }).id;
}

const url = (token: string, id: string) => `${ORIGIN}/e/${token}/photos/${id}/comments`;

const post = (token: string, id: string, body: unknown, guest = "Bob") =>
  exports.default.fetch(url(token, id), {
    method: "POST",
    headers: { cookie: `guest_name=${guest}`, "content-type": "application/json" },
    body: JSON.stringify({ body }),
  });

const list = async (token: string, id: string) =>
  ((await (await exports.default.fetch(url(token, id))).json()) as { comments: { id: number; guest_name: string; body: string }[] }).comments;

describe("comments", () => {
  it("lists comments oldest first with the guest name", async () => {
    const token = "c1".repeat(16);
    const id = await setup(token);
    expect((await post(token, id, "  first  ")).status).toBe(201);
    await post(token, id, "<b>second</b>", "Cy");
    const comments = await list(token, id);
    expect(comments.map((c) => [c.guest_name, c.body])).toEqual([
      ["Bob", "first"],
      ["Cy", "<b>second</b>"],
    ]);
  });

  it("puts each photo's comment count on its tile", async () => {
    const token = "c9".repeat(16);
    const id = await setup(token);
    await post(token, id, "one");
    await post(token, id, "two", "Cy");
    const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } })).text();
    expect(html).toMatch(/<figure[^>]*data-comments="2"/);
  });

  it("limits a comment to 500 characters and needs text and a name", async () => {
    const token = "c2".repeat(16);
    const id = await setup(token);
    expect((await post(token, id, "x".repeat(500))).status).toBe(201);
    expect((await post(token, id, "x".repeat(501))).status).toBe(400);
    expect((await post(token, id, "   ")).status).toBe(400);
    expect((await post(token, id, 5)).status).toBe(400);
    const anon = await exports.default.fetch(url(token, id), { method: "POST", body: "{}" });
    expect(anon.status).toBe(403);
    expect(await list(token, id)).toHaveLength(1);
  });

  it("keeps comments to the right event and photo", async () => {
    const token = "c3".repeat(16);
    const other = "c4".repeat(16);
    const id = await setup(token);
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(HOST, "Other", "2026-06-01", other, Date.now())
      .run();
    expect((await post(other, id, "hi")).status).toBe(404);
    expect((await exports.default.fetch(url(other, id))).status).toBe(404);
    expect((await post(token, "00000000-0000-0000-0000-000000000000", "hi")).status).toBe(404);
  });

  it("lets only the host delete a comment", async () => {
    const token = "c5".repeat(16);
    const id = await setup(token);
    const created = (await (await post(token, id, "rude")).json()) as { id: number };
    const del = (cookie: string) =>
      exports.default.fetch(`${url(token, id)}/${created.id}/delete`, { method: "POST", headers: { cookie } });
    expect((await del("guest_name=Bob")).status).toBe(403);
    expect(await list(token, id)).toHaveLength(1);
    expect((await del(await signIn("tok-comments-1"))).status).toBe(204);
    expect(await list(token, id)).toHaveLength(0);
  });

  it("deletes comments with the photo", async () => {
    const token = "c6".repeat(16);
    const id = await setup(token);
    await post(token, id, "bye");
    const cookie = await signIn("tok-comments-2");
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/delete`, { method: "POST", headers: { cookie } });
    expect(res.status).toBe(204);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE photo_id = ?").bind(id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });
});

it("tells the host when a comment they delete is already gone, and never deletes one from another photo", async () => {
  const host = await signIn("tok-comment-gone");
  const [token, otherToken] = ["ca".repeat(16), "cb".repeat(16)];
  const [id, otherId] = [await setup(token), await setup(otherToken)];
  const kept = ((await (await post(otherToken, otherId, "Kept")).json()) as { id: number }).id;
  const remove = async (commentId: number) => (await exports.default.fetch(`${url(token, id)}/${commentId}/delete`, { method: "POST", headers: { cookie: host } })).status;
  expect(await remove(kept)).toBe(404);
  expect(await remove(999_999)).toBe(404);
  expect((await list(otherToken, otherId)).map((comment) => comment.body)).toEqual(["Kept"]);
});
