import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST = "host@example.com";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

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

const post = async (token: string, id: string, body: unknown, guest = "Bob", guestId: string = crypto.randomUUID()) =>
  exports.default.fetch(url(token, id), {
    method: "POST",
    headers: { cookie: `guest_name=${guest}; ${await signedGuestCookie(token, guestId)}`, "content-type": "application/json" },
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

describe("the hourly limit on a guest's comments", () => {
  const LIMIT = 100;
  const postAs = (token: string, id: string, guestId: string, cookie = "") =>
    exports.default.fetch(url(token, id), {
      method: "POST",
      headers: { cookie: cookie || `guest_name=Bob`, "content-type": "application/json" },
      body: JSON.stringify({ body: `from ${guestId}` }),
    });
  const signed = async (token: string, guestId: string) => `guest_name=Bob; ${await signedGuestCookie(token, guestId)}`;
  const count = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM comments").first<{ n: number }>())!.n;

  it("lets a guest post up to the limit, then refuses the next with a message and saves nothing", async () => {
    const token = "d1".repeat(16);
    const id = await setup(token);
    const guest = crypto.randomUUID();
    const cookie = await signed(token, guest);
    const statuses = [];
    for (let i = 0; i < LIMIT; i++) statuses.push((await postAs(token, id, guest, cookie)).status);
    expect(statuses.every((status) => status === 201)).toBe(true);
    const before = await count();
    const refused = await postAs(token, id, guest, cookie);
    expect(refused.status).toBe(429);
    const message = await refused.text();
    expect(message).toBe("You’ve posted a lot of comments in the last hour. Please wait a little and try again.");
    expect(message.match(/try again/gi)).toHaveLength(1);
    expect(await count()).toBe(before);
  });

  it("still takes comments from another guest in the event, and from the same guest in another event", async () => {
    const [token, otherToken] = ["d2".repeat(16), "d3".repeat(16)];
    const [id, otherId] = [await setup(token), await setup(otherToken)];
    const guest = crypto.randomUUID();
    const insert = env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at, guest_id) VALUES (?, 'Bob', 'hi', ?, ?)");
    await env.DB.batch(Array.from({ length: LIMIT }, () => insert.bind(id, Date.now(), guest)));
    expect((await postAs(token, id, guest, await signed(token, guest))).status).toBe(429);
    expect((await postAs(token, id, "other", await signed(token, crypto.randomUUID()))).status).toBe(201);
    expect((await postAs(otherToken, otherId, guest, await signed(otherToken, guest))).status).toBe(201);
  });

  it("lets the guest comment again once the hour has passed", async () => {
    const token = "d4".repeat(16);
    const id = await setup(token);
    const guest = crypto.randomUUID();
    const cookie = await signed(token, guest);
    for (let i = 0; i < LIMIT; i++) expect((await postAs(token, id, guest, cookie)).status).toBe(201);
    expect((await postAs(token, id, guest, cookie)).status).toBe(429);
    await env.DB.prepare("UPDATE comments SET created_at = created_at - 3600000 WHERE photo_id = ?").bind(id).run();
    expect((await postAs(token, id, guest, cookie)).status).toBe(201);
  });

  it("never limits the host", async () => {
    const token = "d5".repeat(16);
    const id = await setup(token);
    const host = await signIn("tok-comment-limit-host");
    for (let i = 0; i <= LIMIT + 5; i++) expect((await postAs(token, id, "host", host)).status).toBe(201);
  });

  it("asks a guest without the event page's signed id to reload, and saves nothing", async () => {
    const token = "d6".repeat(16);
    const id = await setup(token);
    const unsigned = await postAs(token, id, "x", `guest_name=Bob; guest_id_${token}=${crypto.randomUUID()}`);
    expect(unsigned.status).toBe(403);
    expect(await unsigned.text()).toBe("Reload the page to comment.");
    expect(await list(token, id)).toHaveLength(0);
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

describe("the host's comments", () => {
  it("are marked as the host's, and those of a guest who calls themselves Host are not", async () => {
    const token = "cf".repeat(16);
    const id = await setup(token);
    for (const name of ["host", "Host", "%20HOST%20"]) expect((await post(token, id, `I am ${name}`, name)).status).toBe(201);
    const host = await signIn("tok-comments-host");
    const posted = await exports.default.fetch(url(token, id), { method: "POST", headers: { cookie: host, "content-type": "application/json" }, body: JSON.stringify({ body: "Welcome" }) });
    expect(await posted.json()).toMatchObject({ guest_name: "Host", body: "Welcome", by_host: true });
    const listed = (await (await exports.default.fetch(url(token, id))).json()) as { comments: { body: string; by_host: boolean }[] };
    expect(listed.comments.map((c) => [c.body, c.by_host])).toEqual([
      ["I am host", false],
      ["I am Host", false],
      ["I am %20HOST%20", false],
      ["Welcome", true],
    ]);
    expect(await (await post(token, id, "Me too", "Host")).json()).toMatchObject({ guest_name: "Host", by_host: false });
  });
});
