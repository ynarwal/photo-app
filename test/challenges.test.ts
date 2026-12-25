import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST = "challenges@example.com";
const GUEST_ID = "11111111-2222-3333-4444-555555555555";
const OTHER_GUEST_ID = "66666666-7777-8888-9999-000000000000";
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
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(HOST, "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

function post(path: string, cookie: string, form: Record<string, string> = {}) {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    redirect: "manual",
  });
}

async function challenges(eventId: number) {
  const rows = await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? AND challenge_position IS NOT NULL ORDER BY challenge_position")
    .bind(eventId)
    .all<{ id: number; name: string }>();
  return rows.results;
}

async function upload(token: string, album: string, guestId = GUEST_ID) {
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  body.append("album", album);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, guestId)}` } });
}

const guestPage = async (token: string, guestId = GUEST_ID) =>
  (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=Ann; guest_id_${token}=${guestId}` } })).text();

describe("photo challenges", () => {
  it("lets the host add a challenge, which becomes an album, and goes back to the card", async () => {
    const id = await event("c0000000000000000000000000000001");
    const cookie = await signIn("c1");
    const res = await post(`/host/events/${id}/challenges?from=guest-page`, cookie, { name: "  The first dance  " });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}/guest-page`);
    expect((await challenges(id)).map((c) => c.name)).toEqual(["The first dance"]);

    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();
    expect(page).toContain('<span class="name">The first dance</span>');
    expect(page).not.toContain('aria-label="Add The first dance"');
    expect(page).toContain('aria-label="Add The cake"');
  });

  it("refuses empty and too long names, ignores a duplicate and stops at twelve", async () => {
    const id = await event("c0000000000000000000000000000002");
    const cookie = await signIn("c2");
    expect((await post(`/host/events/${id}/challenges`, cookie, { name: "   " })).status).toBe(400);
    expect((await post(`/host/events/${id}/challenges`, cookie, { name: "x".repeat(51) })).status).toBe(400);
    await post(`/host/events/${id}/challenges`, cookie, { name: "The cake" });
    expect((await post(`/host/events/${id}/challenges`, cookie, { name: "the CAKE" })).status).toBe(303);
    expect(await challenges(id)).toHaveLength(1);

    for (let i = 2; i <= 12; i++) await post(`/host/events/${id}/challenges`, cookie, { name: `Prompt ${i}` });
    expect(await challenges(id)).toHaveLength(12);
    expect((await post(`/host/events/${id}/challenges`, cookie, { name: "One too many" })).status).toBe(400);
    expect(await challenges(id)).toHaveLength(12);
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();
    expect(page).not.toContain('class="challenge-add"');
  });

  it("turns an existing album with the same name into a challenge instead of making a second one", async () => {
    const id = await event("c0000000000000000000000000000003");
    const cookie = await signIn("c3");
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id").bind(id, "Something blue", Date.now()).first<{ id: number }>();
    await post(`/host/events/${id}/challenges`, cookie, { name: "Something blue" });
    expect(await challenges(id)).toEqual([{ id: album!.id, name: "Something blue" }]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM albums WHERE event_id = ?").bind(id).first()).toEqual({ n: 1 });
  });

  it("moves challenges up and down, and does nothing past either end", async () => {
    const id = await event("c0000000000000000000000000000004");
    const cookie = await signIn("c4");
    for (const name of ["A", "B", "C"]) await post(`/host/events/${id}/challenges`, cookie, { name });
    const [a, b, c] = await challenges(id);
    expect((await post(`/host/events/${id}/challenges/${c!.id}/up`, cookie)).status).toBe(303);
    expect((await challenges(id)).map((x) => x.name)).toEqual(["A", "C", "B"]);
    await post(`/host/events/${id}/challenges/${a!.id}/down`, cookie);
    expect((await challenges(id)).map((x) => x.name)).toEqual(["C", "A", "B"]);
    expect((await post(`/host/events/${id}/challenges/${c!.id}/up`, cookie)).status).toBe(303);
    expect((await post(`/host/events/${id}/challenges/${b!.id}/down`, cookie)).status).toBe(303);
    expect((await challenges(id)).map((x) => x.name)).toEqual(["C", "A", "B"]);
  });

  it("deletes an empty challenge, but keeps one with photos as a plain album", async () => {
    const token = "c0000000000000000000000000000005";
    const id = await event(token);
    const cookie = await signIn("c5");
    await post(`/host/events/${id}/challenges`, cookie, { name: "Empty" });
    await post(`/host/events/${id}/challenges`, cookie, { name: "Full" });
    const [empty, full] = await challenges(id);
    const photo = (await (await upload(token, String(full!.id))).json()) as { id: string };

    expect((await post(`/host/events/${id}/challenges/${empty!.id}/remove`, cookie)).status).toBe(303);
    expect((await post(`/host/events/${id}/challenges/${full!.id}/remove`, cookie)).status).toBe(303);
    expect(await challenges(id)).toEqual([]);
    expect(await env.DB.prepare("SELECT id FROM albums WHERE id = ?").bind(empty!.id).first()).toBeNull();
    expect(await env.DB.prepare("SELECT name FROM albums WHERE id = ?").bind(full!.id).first()).toEqual({ name: "Full" });
    expect(await env.DB.prepare("SELECT album_id FROM photos WHERE id = ?").bind(photo.id).first()).toEqual({ album_id: full!.id });
    expect((await post(`/host/events/${id}/challenges/${full!.id}/remove`, cookie)).status).toBe(404);
  });

  it("does not let a host change another event's challenge, or a plain album, through their own event", async () => {
    const mine = await event("c0000000000000000000000000000006");
    const theirs = await event("c0000000000000000000000000000007");
    const cookie = await signIn("c6");
    await post(`/host/events/${theirs}/challenges`, cookie, { name: "Theirs" });
    const [other] = await challenges(theirs);
    for (const action of ["up", "down", "remove"]) {
      expect((await post(`/host/events/${mine}/challenges/${other!.id}/${action}`, cookie)).status).toBe(404);
    }
    const plain = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id").bind(mine, "Plain", Date.now()).first<{ id: number }>();
    expect((await post(`/host/events/${mine}/challenges/${plain!.id}/remove`, cookie)).status).toBe(404);
    expect(await env.DB.prepare("SELECT name FROM albums WHERE id = ?").bind(plain!.id).first()).toEqual({ name: "Plain" });
    expect(await challenges(theirs)).toHaveLength(1);
  });

  it("files a photo added from a challenge into its album and refuses another event's challenge", async () => {
    const token = "c0000000000000000000000000000008";
    const otherToken = "c0000000000000000000000000000009";
    const id = await event(token);
    const otherId = await event(otherToken);
    const cookie = await signIn("c7");
    await post(`/host/events/${id}/challenges`, cookie, { name: "The cake" });
    await post(`/host/events/${otherId}/challenges`, cookie, { name: "Elsewhere" });
    const [cake] = await challenges(id);
    const [elsewhere] = await challenges(otherId);

    const created = await upload(token, String(cake!.id));
    expect(created.status).toBe(201);
    const { id: photoId } = (await created.json()) as { id: string };
    expect(await env.DB.prepare("SELECT album_id FROM photos WHERE id = ?").bind(photoId).first()).toEqual({ album_id: cake!.id });

    expect((await upload(token, String(elsewhere!.id))).status).toBe(400);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE album_id = ?").bind(elsewhere!.id).first()).toEqual({ n: 0 });
  });

  it("shows guests the challenges in order with a done mark only for their own", async () => {
    const token = "c000000000000000000000000000000a";
    const id = await event(token);
    const cookie = await signIn("c8");
    for (const name of ["Someone laughing", "The cake <b>"]) await post(`/host/events/${id}/challenges`, cookie, { name });
    const [laughing, cake] = await challenges(id);
    await post(`/host/events/${id}/challenges/${cake!.id}/up`, cookie);
    await upload(token, String(laughing!.id));

    const page = await guestPage(token);
    expect(page).toContain('<section id="challenges"');
    expect(page.indexOf("The cake &#60;b&#62;")).toBeLessThan(page.indexOf("Someone laughing"));
    expect(page).toContain(`class="challenge done" data-album="${laughing!.id}"`);
    expect(page).toContain(`class="challenge" data-album="${cake!.id}"`);
    expect(page).toContain("1 of 2 done");
    expect(page).toContain(`data-album="${cake!.id}" aria-pressed="false">The cake &#60;b&#62;</button>`);

    const otherPage = await guestPage(token, OTHER_GUEST_ID);
    expect(otherPage).not.toContain("challenge done");
    expect(otherPage).toContain("0 of 2 done");
    expect(page).toContain('data-count="1">1 photo</span>');
    expect(page).toContain('data-count="0">Be the first</span>');
    expect(otherPage).toContain('data-count="1">1 photo</span>');
  });

  it("shows no challenges when there are none, or to viewers of a Just me event", async () => {
    const token = "c000000000000000000000000000000b";
    const id = await event(token);
    const cookie = await signIn("c9");
    expect(await guestPage(token)).not.toContain('<section id="challenges"');
    await post(`/host/events/${id}/challenges`, cookie, { name: "The cake" });
    expect(await guestPage(token)).toContain('<section id="challenges"');

    await env.DB.prepare("UPDATE events SET just_me = 1 WHERE id = ?").bind(id).run();
    expect(await guestPage(token)).not.toContain('<section id="challenges"');
    const hostPage = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();
    expect(hostPage).not.toContain("Photo challenges");
  });
});

it("leaves the order alone when the host adds a challenge the event already has", async () => {
  const id = await event("c000000000000000000000000000000d");
  const cookie = await signIn("c-again");
  for (const name of ["The cake", "The toast", "the CAKE"]) await post(`/host/events/${id}/challenges`, cookie, { name });
  expect((await challenges(id)).map((challenge) => challenge.name)).toEqual(["The cake", "The toast"]);
});
