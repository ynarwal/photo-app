import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const HEART_ON = 'aria-pressed="true" aria-label="Like photo by';
let events = 0;

type Guest = { cookies: Map<string, string> };

function newGuest(name: string): Guest {
  return { cookies: new Map([["guest_name", name]]) };
}

// Sends the guest's cookies and keeps the ones that come back, as their browser does.
async function visit(guest: Guest, path: string, init: RequestInit = {}): Promise<Response> {
  const cookie = [...guest.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  const response = await exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual", ...init, headers: { cookie } });
  for (const set of response.headers.getSetCookie()) {
    const [name, value] = set.split(";")[0]!.split("=");
    guest.cookies.set(name!, value!);
  }
  return response;
}

async function newEvent(): Promise<{ id: number; token: string }> {
  const token = (++events).toString(16).padStart(32, "0");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('names@example.com', 'Names', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  return { id: row!.id, token };
}

let photos = 0;
async function addPhoto(guest: Guest, token: string): Promise<string> {
  const size = 10 + ++photos;
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", size)], "t.jpg", { type: "image/jpeg" }));
  await visit(guest, `/e/${token}`);
  const response = await visit(guest, `/e/${token}/photos`, { method: "POST", body });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

const like = async (guest: Guest, token: string, id: string, method: "POST" | "DELETE") => (await visit(guest, `/e/${token}/photos/${id}/like`, { method })).json();
const seesOwnLike = async (guest: Guest, token: string) => (await (await visit(guest, `/e/${token}`)).text()).includes(HEART_ON);

async function twoSams(token: string): Promise<[Guest, Guest]> {
  const sams: [Guest, Guest] = [newGuest("Sam"), newGuest("Sam")];
  for (const sam of sams) await visit(sam, `/e/${token}`);
  return sams;
}

it("gives two guests with the same name a like each, and lets each take back only their own", async () => {
  const { token } = await newEvent();
  const [sam, otherSam] = await twoSams(token);
  const id = await addPhoto(sam, token);

  expect(await like(sam, token, id, "POST")).toEqual({ liked: true, count: 1 });
  expect(await seesOwnLike(sam, token)).toBe(true);
  expect(await seesOwnLike(otherSam, token)).toBe(false);
  expect(await like(otherSam, token, id, "DELETE")).toEqual({ liked: false, count: 1 });
  expect(await like(otherSam, token, id, "POST")).toEqual({ liked: true, count: 2 });
  expect(await (await visit(sam, `/e/${token}/photos/${id}/like`)).json()).toEqual({ names: ["Sam", "Sam"] });
  expect(await like(sam, token, id, "DELETE")).toEqual({ liked: false, count: 1 });
  expect(await seesOwnLike(otherSam, token)).toBe(true);
});

it("keeps a guest's like theirs after they change their name", async () => {
  const { token } = await newEvent();
  const guest = newGuest("Sam");
  await visit(guest, `/e/${token}`);
  const id = await addPhoto(guest, token);
  await like(guest, token, id, "POST");
  guest.cookies.set("guest_name", "Samantha");
  expect(await seesOwnLike(guest, token)).toBe(true);
  expect(await like(guest, token, id, "DELETE")).toEqual({ liked: false, count: 0 });
});

it("lets a guest take back their like through a new event link", async () => {
  const { id: eventId, token } = await newEvent();
  const [sam, otherSam] = await twoSams(token);
  const id = await addPhoto(sam, token);
  await like(sam, token, id, "POST");

  const newToken = "f".repeat(32);
  await env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind(newToken, eventId).run();
  expect(await seesOwnLike(otherSam, newToken)).toBe(false);
  expect(await seesOwnLike(sam, newToken)).toBe(true);
  expect(await like(sam, newToken, id, "DELETE")).toEqual({ liked: false, count: 0 });
});

it("still counts and names a like saved by name only, but gives it to nobody", async () => {
  const { token } = await newEvent();
  const [sam, otherSam] = await twoSams(token);
  const id = await addPhoto(sam, token);
  await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Sam', 1)").bind(id).run();

  for (const guest of [sam, otherSam]) {
    expect(await seesOwnLike(guest, token)).toBe(false);
    expect(await like(guest, token, id, "DELETE")).toEqual({ liked: false, count: 1 });
  }
  expect(await like(sam, token, id, "POST")).toEqual({ liked: true, count: 2 });
  expect(await like(sam, token, id, "DELETE")).toEqual({ liked: false, count: 1 });
  expect(await (await visit(sam, `/e/${token}/photos/${id}/like`)).json()).toEqual({ names: ["Sam"] });
});

it("remembers a guest whose first request is a like", async () => {
  const { token } = await newEvent();
  const id = await addPhoto(newGuest("Ann"), token);
  const guest = newGuest("Sam");
  expect(await like(guest, token, id, "POST")).toEqual({ liked: true, count: 1 });
  expect(await like(guest, token, id, "POST")).toEqual({ liked: true, count: 1 });
  expect(await like(guest, token, id, "DELETE")).toEqual({ liked: false, count: 0 });
});

it("never lets a guest delete a photo from someone else with their name", async () => {
  const { token } = await newEvent();
  const [sam, otherSam] = await twoSams(token);
  const id = await addPhoto(sam, token);

  expect((await visit(otherSam, `/e/${token}/photos/${id}/delete`, { method: "POST" })).status).toBe(403);
  const selected = await visit(otherSam, `/e/${token}/photos/delete`, { method: "POST", body: JSON.stringify({ ids: [id] }) });
  expect(await selected.json()).toEqual({ deleted: [] });

  await env.DB.prepare("UPDATE photos SET guest_id = NULL WHERE id = ?").bind(id).run();
  for (const guest of [sam, otherSam]) {
    expect((await visit(guest, `/e/${token}/photos/${id}/delete`, { method: "POST" })).status).toBe(403);
  }
});
