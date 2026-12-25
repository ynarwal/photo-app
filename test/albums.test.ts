import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST = "host@example.com";
let uploadCount = 0;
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

async function event(token: string) {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(HOST, "Party", "2026-06-01", token, Date.now())
    .run();
}

const send = (token: string, path: string, body: unknown, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/albums${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

async function upload(token: string, album?: string) {
  const body = new FormData();
  body.append("original", jpeg(7 + ++uploadCount));
  body.append("thumb", jpeg(3));
  if (album !== undefined) body.append("album", album);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

describe("albums", () => {
  it("lets only the host create, rename and delete albums", async () => {
    await event("00000000000000000000000000000001");
    expect((await send("00000000000000000000000000000001", "", { name: "Ceremony" })).status).toBe(403);
    const cookie = await signIn("s1");
    expect((await send("00000000000000000000000000000001", "", { name: "  " }, cookie)).status).toBe(400);
    expect((await send("00000000000000000000000000000001", "", { name: "x".repeat(51) }, cookie)).status).toBe(400);
    const created = await send("00000000000000000000000000000001", "", { name: "Ceremony" }, cookie);
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: number };

    expect((await send("00000000000000000000000000000001", `/${id}/rename`, { name: "Day 2" })).status).toBe(403);
    expect((await send("00000000000000000000000000000001", `/${id}/rename`, { name: "Day 2" }, cookie)).status).toBe(200);
    expect((await env.DB.prepare("SELECT name FROM albums WHERE id = ?").bind(id).first<{ name: string }>())?.name).toBe("Day 2");

    expect((await send("00000000000000000000000000000001", `/${id}/delete`, {})).status).toBe(403);
    expect((await send("00000000000000000000000000000001", `/${id}/delete`, {}, cookie)).status).toBe(204);
    expect(await env.DB.prepare("SELECT id FROM albums WHERE id = ?").bind(id).first()).toBeNull();
  });

  it("does not let a host touch another event's album", async () => {
    await event("00000000000000000000000000000002");
    await event("00000000000000000000000000000003");
    const cookie = await signIn("s2");
    const { id } = (await (await send("00000000000000000000000000000002", "", { name: "Mine" }, cookie)).json()) as { id: number };
    expect((await send("00000000000000000000000000000003", `/${id}/rename`, { name: "Hijack" }, cookie)).status).toBe(404);
    expect((await send("00000000000000000000000000000003", `/${id}/delete`, {}, cookie)).status).toBe(404);
  });

  it("keeps photos when their album is deleted", async () => {
    await event("00000000000000000000000000000004");
    const cookie = await signIn("s3");
    const { id } = (await (await send("00000000000000000000000000000004", "", { name: "Ceremony" }, cookie)).json()) as { id: number };
    const photo = (await (await upload("00000000000000000000000000000004", String(id))).json()) as { id: string };
    expect((await env.DB.prepare("SELECT album_id FROM photos WHERE id = ?").bind(photo.id).first<{ album_id: number }>())?.album_id).toBe(id);

    await send("00000000000000000000000000000004", `/${id}/delete`, {}, cookie);
    const row = await env.DB.prepare("SELECT album_id FROM photos WHERE id = ?").bind(photo.id).first<{ album_id: number | null }>();
    expect(row?.album_id).toBeNull();
    expect((await exports.default.fetch(`${ORIGIN}/e/00000000000000000000000000000004/photos/${photo.id}/thumb`)).status).toBe(200);
  });

  it("rejects an upload to an album from another event and allows none", async () => {
    await event("00000000000000000000000000000005");
    await event("00000000000000000000000000000006");
    const cookie = await signIn("s4");
    const { id } = (await (await send("00000000000000000000000000000005", "", { name: "Other" }, cookie)).json()) as { id: number };
    expect((await upload("00000000000000000000000000000006", String(id))).status).toBe(400);
    expect((await upload("00000000000000000000000000000006", "")).status).toBe(201);
    expect((await upload("00000000000000000000000000000006")).status).toBe(201);
  });

  it("shows a tab per album with each photo tagged by album", async () => {
    await event("00000000000000000000000000000007");
    const cookie = await signIn("s5");
    const { id } = (await (await send("00000000000000000000000000000007", "", { name: "Ceremony <b>" }, cookie)).json()) as { id: number };
    const inAlbum = (await (await upload("00000000000000000000000000000007", String(id))).json()) as { id: string };
    const loose = (await (await upload("00000000000000000000000000000007")).json()) as { id: string };
    const page = await (await exports.default.fetch(`${ORIGIN}/e/00000000000000000000000000000007`, { headers: { cookie: "guest_name=Ann" } })).text();
    expect(page).toContain("All photos</button>");
    expect(page).toContain(`data-album="${id}" aria-pressed="false">Ceremony &#60;b&#62;</button>`);
    expect(page).toContain(`<figure data-album="${id}" data-comments="0"><button type="button" class="open" data-id="${inAlbum.id}"`);
    expect(page).toContain(`<figure data-album="" data-comments="0"><button type="button" class="open" data-id="${loose.id}"`);
    expect(page).not.toContain('id="album-new"');
    expect(page).not.toContain('id="album-name-sheet"');
    const hostPage = await (await exports.default.fetch(`${ORIGIN}/e/00000000000000000000000000000007`, { headers: { cookie: `guest_name=Ann; ${cookie}` } })).text();
    expect(hostPage).toContain('id="album-new"');
    expect(hostPage).toContain('id="album-name-sheet"');
    expect(hostPage).toContain('id="album-delete-sheet"');
    expect(hostPage).not.toContain('prompt("');
    expect(hostPage).not.toContain('confirm("');
  });
});

describe("moving a photo into an album", () => {
  const move = (token: string, photo: string, album: unknown, cookie?: string) =>
    exports.default.fetch(`${ORIGIN}/e/${token}/photos/${photo}/album`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ album }),
    });
  const albumOf = async (photo: string) => (await env.DB.prepare("SELECT album_id FROM photos WHERE id = ?").bind(photo).first<{ album_id: number | null }>())?.album_id;

  it("lets only the host move a photo, and only into this event's albums", async () => {
    const token = "00000000000000000000000000000008";
    await event(token);
    await event("00000000000000000000000000000009");
    const cookie = await signIn("s6");
    const { id } = (await (await send(token, "", { name: "Ceremony" }, cookie)).json()) as { id: number };
    const other = (await (await send("00000000000000000000000000000009", "", { name: "Other" }, cookie)).json()) as { id: number };
    const photo = (await (await upload(token)).json()) as { id: string };

    expect((await move(token, photo.id, id)).status).toBe(403);
    expect(await albumOf(photo.id)).toBeNull();
    expect((await move(token, photo.id, other.id, cookie)).status).toBe(404);
    expect((await move(token, photo.id, "x", cookie)).status).toBe(400);
    expect((await move(token, photo.id, id, cookie)).status).toBe(200);
    expect(await albumOf(photo.id)).toBe(id);
    expect((await move(token, photo.id, null, cookie)).status).toBe(200);
    expect(await albumOf(photo.id)).toBeNull();
  });
});
